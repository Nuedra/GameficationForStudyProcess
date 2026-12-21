export type AchievementView = 'tree' | 'cards' | 'list';

export function readPreference<T>(key?: string): T | undefined {
    if (!key) return;
    try {
        return JSON.parse(localStorage.getItem(key) || 'null') ?? undefined;
    } catch {
        return;
    }
}

export function storePreference(key: string | undefined, value: unknown): void {
    if (!key) return;
    try {
        if (value == null) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Просмотр остаётся доступным и при запрете локального хранилища.
    }
}

export function displayPreferences(key?: string, awardId?: string, appTheme?: 'dark' | 'light') {
    const saved = readPreference<{ view: AchievementView; dark: boolean }>(key);
    const view: AchievementView = saved?.view === 'cards' || saved?.view === 'list' ? saved.view : 'tree';
    return { view: awardId ? 'tree' as const : view, dark: appTheme ? appTheme === 'dark' : saved?.dark === true };
}
