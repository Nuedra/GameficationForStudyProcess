(() => {
    const key = 'nir:theme';
    const root = document.documentElement;
    const userId = document.currentScript?.dataset.userId;

    function savedTheme() {
        try {
            const saved = localStorage.getItem(key);
            if (saved === 'dark' || saved === 'light') return saved;
            // При первом открытии подхватываем прежний выбор темы дерева.
            if (userId && JSON.parse(localStorage.getItem('nir:achievements:' + userId))?.dark === true) {
                localStorage.setItem(key, 'dark');
                return 'dark';
            }
        } catch { /* Хранилище может быть недоступно. */ }
        return 'light';
    }

    function updateButtons() {
        const dark = root.dataset.theme === 'dark';
        document.querySelectorAll('.app-theme-toggle').forEach(button => {
            button.setAttribute('aria-pressed', String(dark));
            button.title = dark ? 'Включить светлую тему' : 'Включить тёмную тему';
        });
    }

    function apply(theme) {
        root.dataset.theme = theme;
        updateButtons();
        window.dispatchEvent(new Event('nir-theme-change'));
    }

    function toggle() {
        const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
        apply(theme);
        try { localStorage.setItem(key, theme); } catch { /* Тема действует до перезагрузки. */ }
    }

    window.nirTheme = { toggle };
    apply(savedTheme());
    document.addEventListener('DOMContentLoaded', () => {
        updateButtons();
        // Blazor заменяет предварительно отрисованную разметку при подключении.
        if (document.querySelector('.page')) {
            new MutationObserver(() => {
                if (document.querySelector('.app-theme-toggle:not([aria-pressed])')) updateButtons();
            }).observe(document.body, { childList: true, subtree: true });
        }
    });
    document.addEventListener('click', event => {
        if (event.target.closest('.app-theme-toggle')) toggle();
    });
    window.addEventListener('storage', event => {
        if (event.key === key || event.key === null) apply(event.newValue === 'dark' ? 'dark' : 'light');
    });
    window.addEventListener('pageshow', event => {
        if (event.persisted) apply(savedTheme());
    });
})();
