BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'courses'
          AND column_name = 'ContentScopeID'
    ) THEN
        RAISE EXCEPTION 'Local database schema is outdated: courses.ContentScopeID is missing. Apply scripts/sql/00_create_local_schema.sql before running 03_seed_student_api.sql.';
    END IF;
END $$;

CREATE TEMP TABLE seed_achievement_ids (
    "Id" uuid PRIMARY KEY
) ON COMMIT DROP;

INSERT INTO seed_achievement_ids ("Id")
SELECT ('00000000-0000-0000-0000-' || lpad(number::text, 12, '0'))::uuid
FROM (
    SELECT generate_series(1, 50) AS number
    UNION ALL
    SELECT generate_series(52, 55) AS number
    UNION ALL
    SELECT generate_series(101, 107) AS number
) AS template_ids;

DELETE FROM "achievement_award_audit_events"
WHERE "AchievementID" IN (SELECT "Id" FROM seed_achievement_ids);

DELETE FROM "achievement_connections"
WHERE "SourceId" IN (SELECT "Id" FROM seed_achievement_ids)
   OR "TargetId" IN (SELECT "Id" FROM seed_achievement_ids);

DELETE FROM "student_achievements"
WHERE "AchievementID" IN (SELECT "Id" FROM seed_achievement_ids);

DELETE FROM "achievement_criterias"
WHERE "AchievementID" IN (SELECT "Id" FROM seed_achievement_ids);

DELETE FROM "achievements"
WHERE "Id" IN (SELECT "Id" FROM seed_achievement_ids);

INSERT INTO "courses"
    ("Id", "Title", "Description", "AuthorEntity", "ContentScopeID", "PreviousID")
VALUES
(
    'a1000000-0000-0000-0000-000000000001',
    'Информатика (полиморфные и абстрактные типы данных)',
    'Демонстрационное прочтение курса для студенческого API',
    'Кафедра информатики',
    'c1000000-0000-0000-0000-000000000001',
    NULL
),
(
    'a1000000-0000-0000-0000-000000000002',
    'Информатика (организация и поиск данных)',
    'Демонстрационное прочтение курса для студенческого API',
    'Кафедра информатики',
    'c1000000-0000-0000-0000-000000000002',
    NULL
),
(
    'a1000000-0000-0000-0000-000000000003',
    'Дискретная математика',
    'Дополнительная демонстрационная дисциплина для проверки нескольких курсов у студента',
    'Кафедра информатики',
    'c1000000-0000-0000-0000-000000000003',
    NULL
)
ON CONFLICT ("Id") DO UPDATE SET
    "Title" = EXCLUDED."Title",
    "Description" = EXCLUDED."Description",
    "AuthorEntity" = EXCLUDED."AuthorEntity",
    "ContentScopeID" = EXCLUDED."ContentScopeID";

INSERT INTO "course_instances" ("CourseID", "Year", "ContentScopeID")
VALUES
(
    'a1000000-0000-0000-0000-000000000001',
    2026,
    'c2000000-0000-0000-0000-000000000001'
),
(
    'a1000000-0000-0000-0000-000000000002',
    2026,
    'c2000000-0000-0000-0000-000000000002'
),
(
    'a1000000-0000-0000-0000-000000000003',
    2026,
    'c2000000-0000-0000-0000-000000000003'
)
ON CONFLICT ("CourseID", "Year") DO UPDATE SET
    "ContentScopeID" = EXCLUDED."ContentScopeID";


DELETE FROM "course_instance_teachers"
WHERE "CourseID" = 'a1000000-0000-0000-0000-000000000002'
  AND "Year" = 2026
  AND "PersonID" = 'b1000000-0000-0000-0000-000000000001';

INSERT INTO "course_instance_teachers"
    ("CourseID", "Year", "PersonID", "StartDate", "EndDate", "IsLead")
VALUES
(
    'a1000000-0000-0000-0000-000000000001',
    2026,
    'b1000000-0000-0000-0000-000000000001',
    TIMESTAMPTZ '2026-01-01T00:00:00Z',
    NULL,
    TRUE
)
ON CONFLICT ("CourseID", "Year", "PersonID") DO UPDATE SET
    "StartDate" = EXCLUDED."StartDate",
    "EndDate" = EXCLUDED."EndDate",
    "IsLead" = EXCLUDED."IsLead";

INSERT INTO "educational_groups"
    ("GroupName", "GroupCaption", "EdProgramID", "AdmissionYear", "StartDate", "EndDate")
VALUES
(
    'ИВТ-101',
    'ИВТ-101',
    'd1000000-0000-0000-0000-000000000001',
    2025,
    TIMESTAMPTZ '2025-09-01T00:00:00Z',
    NULL
),
(
    'ИВТ-102',
    'ИВТ-102',
    'd1000000-0000-0000-0000-000000000001',
    2025,
    TIMESTAMPTZ '2025-09-01T00:00:00Z',
    NULL
)
ON CONFLICT ("GroupName") DO UPDATE SET
    "GroupCaption" = EXCLUDED."GroupCaption",
    "EdProgramID" = EXCLUDED."EdProgramID",
    "AdmissionYear" = EXCLUDED."AdmissionYear",
    "StartDate" = EXCLUDED."StartDate",
    "EndDate" = EXCLUDED."EndDate";

INSERT INTO "students" ("Id", "Name", "Surname", "Group")
SELECT
    ('b0000000-0000-0000-0000-' || lpad(number::text, 12, '0'))::uuid,
    'Студент' || number,
    'Тестовый',
    CASE WHEN number <= 10 OR number >= 21 THEN 'ИВТ-101' ELSE 'ИВТ-102' END
FROM generate_series(1, 22) AS number
ON CONFLICT ("Id") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Surname" = EXCLUDED."Surname",
    "Group" = EXCLUDED."Group";

INSERT INTO "group_students" ("PersonID", "EdGroupID", "StartDate", "EndDate")
SELECT
    ('b0000000-0000-0000-0000-' || lpad(number::text, 12, '0'))::uuid,
    CASE WHEN number <= 10 OR number >= 21 THEN 'ИВТ-101' ELSE 'ИВТ-102' END,
    TIMESTAMPTZ '2025-09-01T00:00:00Z',
    NULL
FROM generate_series(1, 22) AS number
ON CONFLICT ("PersonID", "EdGroupID", "StartDate") DO UPDATE SET
    "EndDate" = EXCLUDED."EndDate";

-- Students 1-12 are enrolled in the first course.
INSERT INTO "course_instance_students"
    ("CourseID", "Year", "PersonID", "StartDate", "EndDate")
SELECT
    'a1000000-0000-0000-0000-000000000001',
    2026,
    ('b0000000-0000-0000-0000-' || lpad(number::text, 12, '0'))::uuid,
    TIMESTAMPTZ '2026-02-01T00:00:00Z',
    NULL
FROM generate_series(1, 12) AS number
ON CONFLICT ("CourseID", "Year", "PersonID") DO UPDATE SET
    "StartDate" = EXCLUDED."StartDate",
    "EndDate" = EXCLUDED."EndDate";

DELETE FROM "course_instance_students"
WHERE "CourseID" = 'a1000000-0000-0000-0000-000000000002'
  AND "Year" = 2026
  AND "PersonID" IN (
      SELECT ('b0000000-0000-0000-0000-' || lpad(number::text, 12, '0'))::uuid
      FROM generate_series(1, 12) AS number
  );

INSERT INTO "course_instance_students"
    ("CourseID", "Year", "PersonID", "StartDate", "EndDate")
SELECT
    'a1000000-0000-0000-0000-000000000002',
    2026,
    ('b0000000-0000-0000-0000-' || lpad(number::text, 12, '0'))::uuid,
    TIMESTAMPTZ '2026-02-01T00:00:00Z',
    NULL
FROM (
    SELECT generate_series(13, 20) AS number
) AS enrolled
ON CONFLICT ("CourseID", "Year", "PersonID") DO UPDATE SET
    "StartDate" = EXCLUDED."StartDate",
    "EndDate" = EXCLUDED."EndDate";

-- Student 1 has two disciplines; students 21-22 make the second leaderboard visible.
INSERT INTO "course_instance_students"
    ("CourseID", "Year", "PersonID", "StartDate", "EndDate")
SELECT
    'a1000000-0000-0000-0000-000000000003',
    2026,
    ('b0000000-0000-0000-0000-' || lpad(number::text, 12, '0'))::uuid,
    TIMESTAMPTZ '2026-02-01T00:00:00Z',
    NULL
FROM (
    VALUES (1), (21), (22)
) AS enrolled(number)
ON CONFLICT ("CourseID", "Year", "PersonID") DO UPDATE SET
    "StartDate" = EXCLUDED."StartDate",
    "EndDate" = EXCLUDED."EndDate";

CREATE TEMP TABLE seed_template_achievements (
    "Number" integer PRIMARY KEY,
    "Title" text NOT NULL,
    "Description" text NOT NULL
) ON COMMIT DROP;

INSERT INTO seed_template_achievements ("Number", "Title", "Description")
VALUES
    (1, 'Подмастерье', 'Знакомство со структурами данных. Впереди — массивы, списки, деревья и графы.'),
    (2, 'Первый коммит', 'Первая версия лабораторной работы в Git. Теперь у проекта есть история изменений.'),
    (3, 'Полпути пройдено!', 'Половина лабораторных работ по информатике позади. В репозитории уже целая коллекция решений.'),
    (4, 'Лабораторный ветеран', 'Все лабораторные работы по информатике пройдены, от первого задания до защиты последнего проекта.'),
    (5, 'Первое появление', 'Знакомство с курсом на первой лекции о типах данных.'),
    (6, 'Уверенный слушатель', 'Регулярное участие в лекциях помогает связать теорию с кодом лабораторных работ.'),
    (7, 'Образцовый студент', 'За постоянное участие в занятиях по информатике на протяжении всего курса.'),
    (8, 'О, массив!', 'Динамический массив растёт вместе с объёмом данных и сохраняет элементы при расширении.'),
    (9, 'Лист, покажись', 'Связный список хранит элементы в отдельных узлах. Ссылки между ними задают порядок обхода.'),
    (10, 'Секвенсор', 'Единый интерфейс последовательности позволяет работать с массивом и списком одинаково.'),
    (11, 'Сегментатор-3000', 'Из большой последовательности можно извлечь нужный фрагмент, задав его границы.'),
    (12, 'Подвинься!', 'В обычной очереди первый пришедший элемент первым выходит на обработку.'),
    (13, 'Дайте приоритет!', 'В очереди с приоритетом самое важное задание может обойти все остальные.'),
    (14, 'Деконструктор', 'Двусторонняя очередь позволяет добавлять и извлекать элементы с обоих концов.'),
    (15, 'СегменДек', 'Сегментированный дек хранит элементы в блоках. При росте к нему можно присоединить ещё один блок.'),
    (16, 'Чистый разум', 'Чистая функция даёт одинаковый результат для одинаковых аргументов и не меняет внешние данные.'),
    (17, 'Двуликий Янус', 'Два подхода к одной операции. Можно изменить саму структуру или вернуть новую копию.'),
    (18, 'Алгебраист', 'Сложение и умножение матриц с проверкой совместимости их размеров.'),
    (19, 'Магистр порядка', 'Правило сравнения задаёт порядок элементов и определяет результат сортировки.'),
    (20, 'Перегруженный', 'Перегрузка операторов позволяет складывать векторы и матрицы привычным знаком «+».'),
    (21, 'Генеральный шаблон', 'Один шаблон контейнера подходит для чисел, строк и собственных типов данных.'),
    (22, 'Сцепщик', 'Две последовательности соединяются в одну с сохранением порядка элементов.'),
    (23, 'Расщепитель', 'Разбиение последовательности на части с сохранением порядка элементов внутри каждой части.'),
    (24, 'Инвертни это!', 'Разворот последовательности меняет местами начало и конец. Двойной разворот возвращает исходный порядок.'),
    (25, 'MapReduce: давай заново', 'Сначала Map преобразует каждый элемент, затем Reduce объединяет результаты в одно значение.'),
    (26, 'Просеял — победил', 'Из всей коллекции остаются только элементы, которые прошли проверку по заданному условию.'),
    (27, 'Фильтруй — не тормози', 'Фильтрация за один проход позволяет обойтись без повторных просмотров коллекции.'),
    (28, 'Башня для продвинутых', 'В списке с пропусками верхние уровни помогают быстро перескакивать через большие группы элементов.'),
    (29, 'Кучник', 'Вершина двоичной кучи всегда хранит минимум или максимум. После удаления вершины куча восстанавливает порядок.'),
    (30, 'B-древовод', 'B-дерево хранит несколько ключей в одном узле. При переполнении узел разделяется.'),
    (31, 'Балансировщик', 'Повороты после вставки или удаления узлов помогают дереву оставаться сбалансированным.'),
    (32, 'Полупорядоченный', 'При частичном порядке некоторые пары элементов нельзя сравнить. Зависимости между задачами — один из примеров.'),
    (33, 'Хешер', 'Хеш-функция указывает, где искать значение по ключу. Отдельная задача — разобраться с совпадениями хешей.'),
    (34, 'Автоперестройка', 'Когда хеш-таблице становится тесно, она расширяется и заново распределяет ключи.'),
    (35, 'Древолаз', 'Обход дерева в глубину и в ширину даёт два разных порядка посещения узлов.'),
    (36, 'Кусок графика', 'Первый граф из вершин и рёбер. Список смежности показывает соседей каждой вершины.'),
    (37, 'Путеискатель', 'Поиск пути между двумя вершинами и восстановление маршрута по шагам.'),
    (38, 'Граф-теоретик', 'Анализ связности графа помогает найти компоненты и понять, какие вершины достижимы друг из друга.'),
    (39, 'Без утечек', 'Аккуратное управление памятью при создании, копировании и удалении структур данных.'),
    (40, 'Аналитик функций', 'Анализ роста времени работы алгоритма при увеличении объёма входных данных.'),
    (41, 'Логик порядка', 'Связь между отношением порядка и устройством структур, которые ускоряют поиск.'),
    (42, 'Властелин рекурсии', 'Рекурсивное решение задачи на дереве сводит её к работе с поддеревьями и базовому случаю.'),
    (43, 'Повелитель линейных структур', 'Преобразование, фильтрация и свёртка данных в массивах и связных списках.'),
    (44, 'Хранитель памяти', 'Копирование и перемещение контейнеров без потери данных и повторного освобождения памяти.'),
    (45, 'Инженер многомерных структур', 'Работа с многомерными данными — от обращения по индексам до операций над матрицами.'),
    (46, 'Очередник', 'Выбор подходящей очереди для задачи с учётом приоритета и порядка обработки элементов.'),
    (47, 'Мастер базы', 'Основы последовательностей — от хранения данных в памяти до общего интерфейса массива и списка.'),
    (48, 'Азбука теории', 'Знакомство с абстрактными типами данных и операциями, которые они поддерживают.'),
    (49, 'Первый опыт', 'Первый разбор задачи на выбор структуры данных и оценку сложности операций.'),
    (50, 'Полпути пройдено!', 'Половина теоретической части курса позади. Основные понятия уже можно применять при анализе алгоритмов.'),
    (52, 'Итоги', 'Итоговая работа объединяет выбор структуры данных, реализацию алгоритма и оценку его сложности.'),
    (53, 'Мастер курса', 'Уверенное владение материалом курса — от проектирования контейнеров до работы с графами.'),
    (54, 'Ас курса', 'За особенно сильный результат в теории и практике программирования.'),
    (55, 'Главный лентяй курса', 'За находчивость в автоматизации рутины. Пока программа делает повторяющуюся работу, можно отдохнуть.');

INSERT INTO "achievements"
    ("Id", "Title", "Description", "Year", "Rarity", "Track", "LabID", "CourseID")
SELECT
    ('00000000-0000-0000-0000-' || lpad("Number"::text, 12, '0'))::uuid,
    "Title",
    "Description",
    2026,
    'common',
    'achievement-graph-template',
    NULL,
    'a1000000-0000-0000-0000-000000000001'::uuid
FROM seed_template_achievements
ON CONFLICT ("Id") DO UPDATE SET
    "Title" = EXCLUDED."Title",
    "Description" = EXCLUDED."Description",
    "Year" = EXCLUDED."Year",
    "Rarity" = EXCLUDED."Rarity",
    "Track" = EXCLUDED."Track",
    "LabID" = EXCLUDED."LabID",
    "CourseID" = EXCLUDED."CourseID";

CREATE TEMP TABLE seed_additional_course_achievements (
    "AchievementNumber" integer PRIMARY KEY,
    "TemplateNumber" integer NOT NULL,
    "Title" text NOT NULL,
    "Description" text NOT NULL
) ON COMMIT DROP;

INSERT INTO seed_additional_course_achievements
    ("AchievementNumber", "TemplateNumber", "Title", "Description")
VALUES
    (101, 1, 'Подмастерье', 'Знакомство с дискретной математикой начинается с множеств, высказываний и отношений.'),
    (102, 2, 'Первый коммит', 'Первое решение задачи по дискретной математике сохранено в репозитории курса.'),
    (103, 3, 'Полпути пройдено!', 'Половина практикума по дискретной математике позади. Первые доказательства уже в копилке решений.'),
    (104, 4, 'Лабораторный ветеран', 'Весь практикум по дискретной математике пройден — от операций над множествами до задач на графах.'),
    (105, 5, 'Первое появление', 'Первая встреча с математической логикой на занятии по дискретной математике.'),
    (106, 6, 'Уверенный слушатель', 'Регулярная работа на лекциях помогает перейти от таблиц истинности к самостоятельным доказательствам.'),
    (107, 7, 'Образцовый студент', 'За постоянное участие в занятиях и разборах задач по дискретной математике.');

INSERT INTO "achievements"
    ("Id", "Title", "Description", "Year", "Rarity", "Track", "LabID", "CourseID")
SELECT
    ('00000000-0000-0000-0000-' || lpad("AchievementNumber"::text, 12, '0'))::uuid,
    "Title",
    "Description",
    2026,
    'common',
    'achievement-graph-template',
    NULL,
    'a1000000-0000-0000-0000-000000000003'::uuid
FROM seed_additional_course_achievements
ON CONFLICT ("Id") DO UPDATE SET
    "Title" = EXCLUDED."Title",
    "Description" = EXCLUDED."Description",
    "Year" = EXCLUDED."Year",
    "Rarity" = EXCLUDED."Rarity",
    "Track" = EXCLUDED."Track",
    "LabID" = EXCLUDED."LabID",
    "CourseID" = EXCLUDED."CourseID";

INSERT INTO "achievement_criterias" ("Id", "IsEnabled", "Expression", "AchievementID")
SELECT
    ('f0000000-0000-0000-0000-' || lpad("Number"::text, 12, '0'))::uuid,
    TRUE,
    'template_achievement_' || "Number",
    ('00000000-0000-0000-0000-' || lpad("Number"::text, 12, '0'))::uuid
FROM seed_template_achievements
ON CONFLICT ("AchievementID") DO UPDATE SET
    "IsEnabled" = EXCLUDED."IsEnabled",
    "Expression" = EXCLUDED."Expression";

INSERT INTO "achievement_criterias" ("Id", "IsEnabled", "Expression", "AchievementID")
SELECT
    ('f1000000-0000-0000-0000-' || lpad("AchievementNumber"::text, 12, '0'))::uuid,
    TRUE,
    'template_achievement_' || "TemplateNumber",
    ('00000000-0000-0000-0000-' || lpad("AchievementNumber"::text, 12, '0'))::uuid
FROM seed_additional_course_achievements
ON CONFLICT ("AchievementID") DO UPDATE SET
    "IsEnabled" = EXCLUDED."IsEnabled",
    "Expression" = EXCLUDED."Expression";

CREATE TEMP TABLE seed_template_edges (
    "Ordinal" integer PRIMARY KEY,
    "SourceNumber" integer NOT NULL,
    "TargetNumber" integer NOT NULL
) ON COMMIT DROP;

INSERT INTO seed_template_edges ("Ordinal", "SourceNumber", "TargetNumber")
VALUES
    (1, 1, 2),
    (2, 1, 5),
    (3, 1, 48),
    (4, 1, 8),
    (5, 1, 12),
    (6, 1, 16),
    (7, 1, 20),
    (8, 1, 24),
    (9, 1, 28),
    (10, 1, 32),
    (11, 1, 36),
    (12, 3, 4),
    (13, 4, 52),
    (14, 5, 6),
    (15, 6, 7),
    (16, 7, 52),
    (17, 48, 49),
    (18, 49, 50),
    (19, 50, 52),
    (20, 8, 9),
    (21, 9, 10),
    (22, 10, 11),
    (23, 11, 47),
    (24, 12, 13),
    (25, 13, 14),
    (26, 14, 15),
    (27, 15, 46),
    (28, 16, 17),
    (29, 17, 18),
    (30, 18, 19),
    (31, 19, 45),
    (32, 20, 21),
    (33, 21, 22),
    (34, 22, 23),
    (35, 23, 44),
    (36, 24, 25),
    (37, 25, 26),
    (38, 26, 27),
    (39, 27, 43),
    (40, 28, 29),
    (41, 29, 30),
    (42, 30, 31),
    (43, 31, 42),
    (44, 32, 33),
    (45, 33, 34),
    (46, 34, 35),
    (47, 35, 41),
    (48, 36, 37),
    (49, 37, 38),
    (50, 38, 39),
    (51, 39, 40),
    (52, 40, 52),
    (53, 41, 52),
    (54, 42, 52),
    (55, 43, 52),
    (56, 44, 52),
    (57, 45, 52),
    (58, 46, 52),
    (59, 47, 52),
    (60, 52, 53),
    (61, 52, 54),
    (62, 52, 55),
    (63, 2, 3);

INSERT INTO "achievement_connections" ("Id", "SourceId", "TargetId")
SELECT
    ('92000000-0000-0000-0000-' || lpad("Ordinal"::text, 12, '0'))::uuid,
    ('00000000-0000-0000-0000-' || lpad("SourceNumber"::text, 12, '0'))::uuid,
    ('00000000-0000-0000-0000-' || lpad("TargetNumber"::text, 12, '0'))::uuid
FROM seed_template_edges
ON CONFLICT ("SourceId", "TargetId") DO UPDATE SET
    "Id" = EXCLUDED."Id";

CREATE TEMP TABLE seed_additional_course_edges (
    "Ordinal" integer PRIMARY KEY,
    "SourceNumber" integer NOT NULL,
    "TargetNumber" integer NOT NULL
) ON COMMIT DROP;

INSERT INTO seed_additional_course_edges ("Ordinal", "SourceNumber", "TargetNumber")
VALUES
    (1, 101, 102),
    (2, 102, 103),
    (3, 103, 104),
    (4, 101, 105),
    (5, 105, 106),
    (6, 106, 107);

INSERT INTO "achievement_connections" ("Id", "SourceId", "TargetId")
SELECT
    ('93000000-0000-0000-0000-' || lpad("Ordinal"::text, 12, '0'))::uuid,
    ('00000000-0000-0000-0000-' || lpad("SourceNumber"::text, 12, '0'))::uuid,
    ('00000000-0000-0000-0000-' || lpad("TargetNumber"::text, 12, '0'))::uuid
FROM seed_additional_course_edges
ON CONFLICT ("SourceId", "TargetId") DO UPDATE SET
    "Id" = EXCLUDED."Id";

INSERT INTO "student_achievements"
    ("Id", "AchievementGotDate", "AchievementFoundDate", "IsNotificationSeen",
     "IsFirstAnimationShown", "LabID", "AchievementID", "StudentID")
VALUES
(
    '91000000-0000-0000-0000-000000000001',
    TIMESTAMPTZ '2026-03-01T10:00:00Z',
    TIMESTAMPTZ '2026-03-01T10:05:00Z',
    TRUE,
    TRUE,
    NULL,
    '00000000-0000-0000-0000-000000000001',
    'b0000000-0000-0000-0000-000000000001'
),
(
    '91000000-0000-0000-0000-000000000002',
    TIMESTAMPTZ '2026-04-01T10:00:00Z',
    TIMESTAMPTZ '2026-04-01T10:05:00Z',
    FALSE,
    FALSE,
    NULL,
    '00000000-0000-0000-0000-000000000002',
    'b0000000-0000-0000-0000-000000000001'
),
(
    '91000000-0000-0000-0000-000000000003',
    TIMESTAMPTZ '2026-03-05T10:00:00Z',
    TIMESTAMPTZ '2026-03-05T10:05:00Z',
    FALSE,
    FALSE,
    NULL,
    '00000000-0000-0000-0000-000000000001',
    'b0000000-0000-0000-0000-000000000002'
),
(
    '91000000-0000-0000-0000-000000000101',
    TIMESTAMPTZ '2026-03-10T10:00:00Z',
    TIMESTAMPTZ '2026-03-10T10:05:00Z',
    TRUE,
    TRUE,
    NULL,
    '00000000-0000-0000-0000-000000000101',
    'b0000000-0000-0000-0000-000000000001'
),
(
    '91000000-0000-0000-0000-000000000102',
    TIMESTAMPTZ '2026-03-12T10:00:00Z',
    TIMESTAMPTZ '2026-03-12T10:05:00Z',
    FALSE,
    FALSE,
    NULL,
    '00000000-0000-0000-0000-000000000102',
    'b0000000-0000-0000-0000-000000000001'
),
(
    '91000000-0000-0000-0000-000000000103',
    TIMESTAMPTZ '2026-03-14T10:00:00Z',
    TIMESTAMPTZ '2026-03-14T10:05:00Z',
    FALSE,
    FALSE,
    NULL,
    '00000000-0000-0000-0000-000000000105',
    'b0000000-0000-0000-0000-000000000001'
),
(
    '91000000-0000-0000-0000-000000000104',
    TIMESTAMPTZ '2026-03-10T11:00:00Z',
    TIMESTAMPTZ '2026-03-10T11:05:00Z',
    TRUE,
    TRUE,
    NULL,
    '00000000-0000-0000-0000-000000000101',
    'b0000000-0000-0000-0000-000000000021'
),
(
    '91000000-0000-0000-0000-000000000105',
    TIMESTAMPTZ '2026-03-12T11:00:00Z',
    TIMESTAMPTZ '2026-03-12T11:05:00Z',
    TRUE,
    TRUE,
    NULL,
    '00000000-0000-0000-0000-000000000102',
    'b0000000-0000-0000-0000-000000000021'
),
(
    '91000000-0000-0000-0000-000000000106',
    TIMESTAMPTZ '2026-03-14T11:00:00Z',
    TIMESTAMPTZ '2026-03-14T11:05:00Z',
    FALSE,
    FALSE,
    NULL,
    '00000000-0000-0000-0000-000000000103',
    'b0000000-0000-0000-0000-000000000021'
),
(
    '91000000-0000-0000-0000-000000000107',
    TIMESTAMPTZ '2026-03-16T11:00:00Z',
    TIMESTAMPTZ '2026-03-16T11:05:00Z',
    FALSE,
    FALSE,
    NULL,
    '00000000-0000-0000-0000-000000000105',
    'b0000000-0000-0000-0000-000000000021'
),
(
    '91000000-0000-0000-0000-000000000108',
    TIMESTAMPTZ '2026-03-18T11:00:00Z',
    TIMESTAMPTZ '2026-03-18T11:05:00Z',
    FALSE,
    FALSE,
    NULL,
    '00000000-0000-0000-0000-000000000106',
    'b0000000-0000-0000-0000-000000000021'
),
(
    '91000000-0000-0000-0000-000000000109',
    TIMESTAMPTZ '2026-03-10T12:00:00Z',
    TIMESTAMPTZ '2026-03-10T12:05:00Z',
    FALSE,
    FALSE,
    NULL,
    '00000000-0000-0000-0000-000000000101',
    'b0000000-0000-0000-0000-000000000022'
)
ON CONFLICT ("StudentID", "AchievementID") DO UPDATE SET
    "AchievementGotDate" = EXCLUDED."AchievementGotDate",
    "AchievementFoundDate" = EXCLUDED."AchievementFoundDate";

COMMIT;
