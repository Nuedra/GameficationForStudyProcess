# Achievement graph component

Компонентная часть для экрана графа достижений.

## Основные файлы

- `src/components/AchievementGraphPanel.vue` — готовая панель личного кабинета с действиями:
  - отрисовать граф;
  - обновить граф;
  - выйти из аккаунта.
- `src/components/GraphComponent.vue` — canvas-отрисовщик XML-графа.
- `src/components/Graph.ts` — фигуры, рёбра, выбор, hover, pan и zoom.
- `src/components/achievementGraphApi.ts` — клиент backend endpoints.
- `src/index.ts` — экспорт компонентов и API-клиента.

## Backend endpoints

- `GET /api/student/courses/{courseId}/{year}/achievements/graph`
- `POST /api/student/courses/{courseId}/{year}/achievements/graph/refresh`
- `POST /api/auth/logout`

## Установка

Команды нужно запускать из папки `Graph.Component`:

```bash
cd Graph.Component
npm install
```

## Подключение

```vue
<AchievementGraphPanel
  :course-id="courseId"
  :year="year"
  @logout="goToLoginPage" />
```

До нажатия "Отрисовать граф" XML не загружается и окно остаётся пустым.

## Просмотр дерева в личном кабинете

Статусы, цвета заливки и замки задаёт сервер. При обновлении графа у вершин, перешедших в состояние `earned`, на четыре секунды появляются волны и искры. При первой загрузке или смене курса этот эффект не запускается.

- **Общий вид** показывает дерево без дополнительной подсветки.
- **Соседи** выделяет выбранную вершину фиолетовым, соседей на расстоянии одного ребра зелёным и двух рёбер голубым. Направление стрелок в этом режиме не учитывается.
- **Достижимость** показывает, куда можно пройти по стрелкам от выбранной вершины. Это свойство графа, оно не меняет условия получения достижений.

Чтобы снять подсветку, повторно нажмите на выбранную вершину или на пустое место. Режим останется активным. Масштабирование и перемещение работают во всех режимах.

## Настройки GraphComponent

Параметр `showAnalysisControls` включает переключатель режимов, `celebrateUpdates` включает анимацию при обновлении. Параметр `editable` разрешает добавлять круги через контекстное меню. В личном кабинете он выключен. При `vertexClickMode="sticky"` повторный щелчок сохраняет выделение подписи.

Компонент читает правила `neighborhoodRule` из XML диалекта и параметры `reachability` из XML графа. Флаг `hidden` исключает из отображения и обхода вершину и связанные с ней рёбра. Для программной проверки вызовите `checkReachability(['id'], true)`. Метод возвращает списки `reachableIds` и `unreachableIds`. Вызов `clearReachabilityEffect()` снимает подсветку.

## Локальный просмотр

```bash
npm run dev
```

На странице `http://127.0.0.1:5173/` можно переключаться между графом NIR до и после обновления и тремя XML-примерами из `src/dev/previewExamples.ts`.

## Тесты

```bash
npm test
```

Тесты проверяют панель действий, загрузку и обновление XML, построение узлов и рёбер, цвета статусов, порядок canvas-отрисовки, zoom, pan и очистку графа.

Для запуска тестов в watch-режиме:

```bash
npm run test:watch
```

## Сборка

```bash
npm run build
```

После сборки обновите файлы библиотеки в приложении из каталога `Graph.Component`.

```bash
cp dist/AchievementGraphComponent.{css,umd.min.js,umd.min.js.map} ../Platform.Application/wwwroot/vendor/achievement-graph/
```
