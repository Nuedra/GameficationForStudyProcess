(function () {
    const mountedApps = new Map();
    let csrfToken = null;

    window.addEventListener('nir-theme-change', () => {
        for (const { props } of mountedApps.values()) {
            if (props.value) props.value = { ...props.value, appTheme: document.documentElement.dataset.theme };
        }
    });

    // Blazor может удалить контейнер при переходе на другую страницу.
    const observer = new MutationObserver(() => {
        for (const [id, entry] of mountedApps) {
            if (!entry.container.isConnected) unmount(id);
        }
    });

    async function protectedGraphFetch(url, options) {
        if (!csrfToken) {
            const tokenResponse = await fetch('/api/auth/csrf', { credentials: 'include' });
            if (!tokenResponse.ok)
                throw new Error('Не удалось получить CSRF-токен графа.');
            csrfToken = (await tokenResponse.json()).token;
        }

        return await fetch(url, {
            ...options,
            credentials: 'include',
            headers: {
                ...(options?.headers || {}),
                'X-CSRF-TOKEN': csrfToken
            }
        });
    }

    async function render(elementId, courseId, year, width, height, awardId) {
        return await loadGraph(elementId, courseId, year, width, height, false, awardId);
    }

    async function renderRefresh(elementId, courseId, year, width, height) {
        return await loadGraph(elementId, courseId, year, width, height, true);
    }

    async function loadGraph(elementId, courseId, year, width, height, useRefresh, awardId) {
        const container = document.getElementById(elementId);
        if (!container)
            return "Контейнер графа не найден.";

        const graphLibrary = window.AchievementGraphComponent;
        if (!window.Vue || !graphLibrary?.GraphComponent)
            return "Компонент графа не загружен.";

        // Adaptive: use the container's actual pixel width
        const containerWidth = container.offsetWidth;
        const effectiveWidth = containerWidth > 100 ? containerWidth : (width || 900);
        const effectiveHeight = (width && height)
            ? Math.round(height * effectiveWidth / width)
            : Math.round(effectiveWidth * 0.62);

        const studentId = container.dataset.studentId;
        const preferencesKey = studentId ? `nir:achievements:${studentId}` : undefined;
        let entry = mountedApps.get(elementId);
        if (!entry || entry.container !== container || entry.courseId !== courseId || entry.year !== year || entry.studentId !== studentId) {
            unmount(elementId);
            entry = { container, studentId, courseId, year, props: window.Vue.shallowRef(null), app: null };
            mountedApps.set(elementId, entry);
            observer.observe(document.body, { childList: true, subtree: true });
        }
        const request = Symbol();
        entry.request = request;
        const isCurrent = () => mountedApps.get(elementId) === entry && entry.request === request;
        if (!entry.app) container.textContent = "Загрузка графа...";

        try {
            const baseUrl = `/api/student/courses/${courseId}/${year}/achievements/graph`;
            const url = useRefresh ? `${baseUrl}/refresh` : baseUrl;

            const requestOptions = {
                method: useRefresh ? 'POST' : 'GET',
                credentials: "include",
                headers: { Accept: "application/xml" }
            };
            const response = useRefresh
                ? await protectedGraphFetch(url, requestOptions)
                : await fetch(url, requestOptions);

            if (!isCurrent()) return "";
            if (!response.ok) {
                const message = await formatError(response);
                if (!isCurrent()) return "";
                unmount(elementId);
                return message;
            }

            const xml = await response.text();
            if (!isCurrent()) return "";
            entry.props.value = {
                key: awardId || 'overview',
                targetAwardId: awardId || undefined,
                xmlData: xml,
                width: effectiveWidth,
                height: effectiveHeight,
                animateCourse: true,
                showAnalysisControls: true,
                showViewportControls: true,
                enableNeighbors: false,
                vertexClickMode: 'none',
                controlsTarget: container.dataset.controlsTarget,
                displayTarget: container.dataset.displayTarget,
                appTheme: document.documentElement.dataset.theme,
                onToggleTheme: window.nirTheme?.toggle,
                preferencesKey,
                cameraKey: preferencesKey && `${preferencesKey}:camera:${courseId}:${year}`,
                onAwardViewed(awardId) {
                    graphLibrary.markAwardViewed(courseId, year, awardId)
                        .catch(error => console.warn('Не удалось сохранить просмотр достижения.', error));
                }
            };

            if (!entry.app) {
                container.textContent = "";
                entry.app = window.Vue.createApp({
                    render() {
                        return window.Vue.h(graphLibrary.GraphComponent, entry.props.value);
                    }
                });
                entry.app.mount(container);
            }
            if (awardId) {
                await window.Vue.nextTick();
                if (isCurrent()) container.scrollIntoView({ block: 'center' });
            }
            return "";
        } catch (error) {
            if (!isCurrent()) return "";
            unmount(elementId);
            return "Не удалось загрузить граф достижений. Повторите запрос.";
        }
    }

    function unmount(elementId) {
        const entry = mountedApps.get(elementId);
        if (!entry) return;
        mountedApps.delete(elementId);
        entry.app?.unmount();
        entry.container.textContent = "";
        if (!mountedApps.size) observer.disconnect();
    }

    async function formatError(response) {
        if (response.status === 401)
            return "Сначала выполните вход студентом.";
        if (response.status === 403)
            return "У студента нет доступа к этому курсу.";
        if (response.status === 404)
            return "Курс за указанный год не найден.";
        const error = await response.json().catch(() => null);
        return error?.message || "Не удалось загрузить граф достижений. Повторите запрос.";
    }

    window.achievementGraphHost = {
        render,
        renderRefresh,
        unmount
    };
})();
