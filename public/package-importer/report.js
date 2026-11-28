import { unityMaterialDetails } from './unity-materials.js'
import { recoveryLabel } from './recovery.js'

const artifactStatus = {
  ready: 'Оригинал', converted: 'Сконвертирован', extracted: 'Извлечён',
  'requires-tool': 'Требуется Blender', 'missing-dependencies': 'Отсутствуют зависимости',
  unsupported: 'Не поддерживается', failed: 'Ошибка',
}

const packageIssues = {
  'fbx-occlusion-unsupported': 'Карта затенения сохранена в GLB',
  'fbx-texture-sampling': 'Часть параметров выборки текстур сохранена в GLB',
  'fbx-material-channel-unavailable': 'Часть каналов материала сохранена в GLB',
  'fbx-alpha-cutoff': 'Порог отсечения прозрачности сохранён в GLB',
  'fbx-alpha-blend-model': 'Исходный режим смешивания описан в GLB и отчёте',
  'fbx-double-sided-model': 'Исходное отсечение сторон описано в GLB и отчёте',
  'fbx-secondary-uv-binding': 'Привязки текстур к дополнительным UV-каналам сохранены в GLB',
  'fbx-unlit-shading': 'Режим материала без освещения описан в GLB',
  'fbx-detail-baked': 'Детализация запечена в карты, исходные слои доступны среди файлов импорта',
  'fbx-specular-model': 'Модель отражений Standard Specular описана в GLB',
  'metadata-guid-invalid': 'Неверный GUID в файле .meta',
  'unity-material-yaml-unrecognized': 'Не удалось разобрать описание материала Unity',
  'unity-material-output-limit': 'Достигнут лимит описаний материалов',
  'unity-version-unavailable': 'Запрошенная версия Unity недоступна',
  'unity-editor-unavailable': 'Подходящий Unity Editor не найден',
  'unity-editor-timeout': 'Истекло время ожидания Unity Editor',
  'unity-editor-failed': 'Ошибка запуска или работы Unity Editor',
  'unity-serialization-excluded': 'Формат или компоненты файла исключены из импорта в Unity',
  'unity-texture-png-unavailable': 'Unity не смогла сохранить эту текстуру в PNG',
  'unity-animation-requires-target-rig': 'Для анимации требуется исходный риг',
  'unity-synthetic-animation-hierarchy': 'Иерархия анимации восстановлена по путям объектов',
  'unity-bundle-type-tree': 'Для объекта отсутствует поддерживаемая схема Unity',
  'unity-bundle-animation-layout': 'Тип кривых или формат анимации Unity не поддерживается',
  'unity-bundle-animation-curve': 'Кривая Unity повреждена или использует неподдерживаемые параметры',
  'unity-bundle-animation-stream': 'Поток ключей Unity повреждён или имеет неподдерживаемую структуру',
  'unity-bundle-animation-binding': 'Анимация управляет неподдерживаемым свойством Unity',
  'unity-bundle-animation-path': 'Путь цели анимации Unity неоднозначен или повреждён',
  'unity-bundle-animation-interpolation': 'Интерполяцию Unity нельзя сохранить в GLB для этого клипа',
  'unity-bundle-animation-quaternion': 'Ключ поворота Unity повреждён или нарушает непрерывность',
  'unity-bundle-animation-value': 'Значение ключа Unity выходит за границы поддержки',
  'unity-bundle-animation-limit': 'Достигнут лимит длительности или числа ключей анимации Unity',
  'unity-bundle-animation-output': 'Файл кривых Unity не прошёл проверку',
  'unity-bundle-animation-fbx-input': 'Данные анимации для FBX не прошли проверку',
  'unity-bundle-animation-fbx-sample-limit': 'Кубические кривые Unity превысили лимит выборки для FBX',
  'fbx-animation-sampling-unsupported': 'Эта версия Blender не сохранила дополнительные точки анимации FBX',
  'unity-bundle-skin-object-layout': 'Структура объекта скелета Unity не поддерживается',
  'unity-bundle-skin-rig-missing': 'Для меша отсутствует связанный SkinnedMeshRenderer',
  'unity-bundle-skin-rig-ambiguous': 'Несколько рендеров назначают мешу разные скелеты',
  'unity-bundle-skin-rig-reference': 'Ссылка на кость или объект скелета Unity недоступна',
  'unity-bundle-skin-rig-hierarchy': 'Иерархия скелета Unity неполная или повреждена',
  'unity-bundle-skin-bone-limit': 'Количество костей выходит за пределы поддержки',
  'unity-bundle-skin-bind-count': 'Количество костей расходится с числом матриц привязки',
  'unity-bundle-skin-bind-matrix': 'Матрица привязки кости Unity повреждена',
  'unity-bundle-skin-transform': 'Преобразование объекта скелета Unity повреждено',
  'unity-bundle-skin-weight-layout': 'Структура весов Unity не поддерживается или повреждена',
  'unity-bundle-skin-influence-limit': 'Меш использует больше восьми влияний на вершину',
  'unity-bundle-skin-weight-value': 'Вес вершины скелета Unity повреждён',
  'unity-bundle-skin-joint': 'Индекс кости вне диапазона или повторяется у одной вершины',
  'unity-bundle-texture-format': 'Кодек текстуры Unity не поддерживается',
  'unity-bundle-texture-shape': 'Поддерживаются одиночные двумерные текстуры',
  'unity-bundle-texture-dimensions': 'Превышен предел размера текстуры или атласа спрайтов',
  'unity-bundle-output-limit': 'Для извлечения в полном разрешении недостаточно бюджета задачи',
  'unity-bundle-texture-size': 'Данных текстуры недостаточно',
  'unity-bundle-texture-bc7-mode': 'Некорректный блок текстуры BC7',
  'unity-bundle-texture-stream-path': 'Текстура ссылается на недопустимый источник данных',
  'unity-bundle-texture-stream-missing': 'Источник данных текстуры отсутствует',
  'unity-bundle-texture-stream-range': 'Данные текстуры выходят за границы источника',
  'unity-bundle-sprite-atlas': 'Атлас спрайта недоступен в этом разделе Unity',
  'unity-bundle-sprite-atlas-key': 'В атласе отсутствует однозначная запись для спрайта',
  'unity-bundle-sprite-atlas-variant': 'Варианты атласов и спрайты с изменённым масштабом не поддерживаются',
  'unity-bundle-sprite-atlas-container': 'Атлас хранит разметку, отдельные спрайты и текстура обрабатываются в своих строках',
  'unity-bundle-sprite-packing': 'Способ упаковки спрайта не поддерживается',
  'unity-bundle-sprite-alpha': 'Раздельный альфа-канал спрайта не поддерживается',
  'unity-bundle-sprite-texture-reference': 'Текстура спрайта недоступна в этом разделе Unity',
  'unity-bundle-sprite-rect': 'Область спрайта выходит за границы текстуры или задана дробными координатами',
  'unity-bundle-audio-resource': 'В клипе отсутствует ссылка на аудиоданные',
  'unity-bundle-audio-stream-path': 'Клип ссылается на недопустимый источник аудиоданных',
  'unity-bundle-audio-stream-missing': 'Источник аудиоданных отсутствует',
  'unity-bundle-audio-stream-range': 'Аудиоданные выходят за границы источника',
  'unity-bundle-audio-bank-format': 'Версия банка аудиоданных не поддерживается',
  'unity-bundle-audio-codec': 'Для аудио Unity поддерживается PCM 16 бит',
  'unity-bundle-audio-bank-layout': 'Структура банка аудиоданных не поддерживается',
  'unity-bundle-audio-bank-size': 'Данных банка недостаточно или его размер повреждён',
  'unity-bundle-audio-metadata': 'Параметры клипа расходятся с аудиоданными',
  'unity-bundle-audio-size': 'WAV превышает лимит 32 МБ',
  'unity-bundle-audio-output': 'Экспортированный WAV не прошёл проверку',
  'unreal-pak-encrypted-entry': 'Запись зашифрована',
  'unreal-pak-invalid-payload': 'Файл не прошёл проверку формата',
  'unreal-pak-orphan-companion': 'Отсутствует связанный пакет Unreal',
  'unreal-pak-unsupported-compression': 'Тип сжатия не поддерживается',
  'unreal-pak-unsupported-entry': 'Тип файла не поддерживается',
  'unreal-iostore-unsupported-entry': 'Тип блока IoStore пока не поддерживается',
  'unreal-iostore-compression': 'Метод сжатия блока IoStore пока не поддерживается',
  'unreal-iostore-payload-limit': 'Достигнут лимит распаковки IoStore',
  'unreal-iostore-space-limit': 'Недостаточно места для извлечения из IoStore',
  'unreal-iostore-invalid-payload': 'Извлечённый файл не прошёл проверку формата',
  'unreal-iostore-texture-ambiguous': 'В пакете несколько корневых текстур',
  'unreal-iostore-texture-layout': 'Структура текстуры Zen не прошла проверку',
  'unreal-iostore-texture-unversioned': 'Для свойств текстуры нужна схема соответствующей версии Unreal',
  'unreal-iostore-texture-property-layout': 'Сериализация свойств текстуры Zen пока не поддерживается',
  'unreal-iostore-texture-derived-data': 'Текстура ссылается на внешние данные Unreal',
  'unreal-iostore-texture-platform': 'Платформенный вариант текстуры Zen пока не поддерживается',
  'unreal-iostore-texture-virtual': 'Виртуальные текстуры Zen пока не поддерживаются',
  'unreal-iostore-texture-format': 'Формат пикселей текстуры Zen пока не поддерживается',
  'unreal-iostore-texture-bc7-mode': 'Текстура Zen содержит блок BC7 с недопустимым режимом',
  'unreal-iostore-texture-bulk-layout': 'Формат блока пикселей Zen пока не поддерживается',
  'unreal-iostore-texture-bulk-range': 'Диапазон пикселей выходит за границы связанного блока',
  'unreal-iostore-texture-mip-unavailable': 'Нет доступного уровня детализации текстуры Zen',
  'unreal-iostore-texture-limit': 'Достигнут лимит экспорта текстур Zen',
  'unreal-iostore-texture-io': 'Ошибка чтения или записи текстуры Zen',
  'unreal-iostore-texture-output': 'PNG из текстуры Zen не прошёл проверку',
  'unreal-iostore-audio-ambiguous': 'В Zen-пакете несколько корневых ресурсов',
  'unreal-iostore-audio-layout': 'Структура SoundWave не прошла проверку',
  'unreal-iostore-audio-unversioned': 'Для свойств SoundWave нужна схема соответствующей версии Unreal',
  'unreal-iostore-audio-property-layout': 'Сериализация свойств SoundWave пока не поддерживается',
  'unreal-iostore-audio-platform': 'Платформенный вариант SoundWave пока не поддерживается',
  'unreal-iostore-audio-cue-points': 'Сериализация звуковых маркеров SoundWave пока не поддерживается',
  'unreal-iostore-audio-format': 'Кодек SoundWave пока не поддерживается',
  'unreal-iostore-audio-bulk-layout': 'Формат блока SoundWave пока не поддерживается',
  'unreal-iostore-audio-bulk-range': 'Диапазон аудио выходит за границы связанного блока',
  'unreal-iostore-audio-bulk-unavailable': 'Отсутствуют данные для одного из блоков SoundWave',
  'unreal-iostore-audio-limit': 'Достигнут лимит экспорта SoundWave',
  'unreal-iostore-audio-io': 'Ошибка чтения или записи SoundWave',
  'unreal-iostore-audio-output': 'Аудиофайл из SoundWave не прошёл проверку',
  'unreal-iostore-mesh-ambiguous': 'В Zen-пакете несколько корневых ресурсов',
  'unreal-iostore-mesh-unversioned': 'Для свойств модели нужна схема соответствующей версии Unreal',
  'unreal-iostore-mesh-property-layout': 'Сериализация свойств модели Zen пока не поддерживается',
  'unreal-iostore-mesh-layout': 'Структура статической модели Zen не прошла проверку',
  'unreal-iostore-mesh-bulk-layout': 'Внешние данные модели Zen выходят за пределы поддерживаемого формата',
  'unreal-iostore-mesh-buffers': 'Не найдено доступной геометрии LOD',
  'unreal-iostore-mesh-limit': 'Достигнут лимит экспорта геометрии Zen',
  'unreal-iostore-mesh-io': 'Ошибка чтения или записи геометрии Zen',
  'unreal-iostore-mesh-material-output': 'Не удалось сохранить все модели с текстурами',
  'unreal-iostore-collision-property-layout': 'Сериализация свойств коллизии Zen пока не поддерживается',
  'unreal-iostore-collision-layout': 'Структура BodySetup в Zen-пакете не прошла проверку',
  'unreal-iostore-collision-size': 'Данные коллизии Zen превышают допустимый размер',
  'unreal-iostore-collision-limit': 'Достигнут лимит обработки коллизий Zen',
  'unreal-iostore-collision-partial': 'Некоторые формы коллизии Zen не удалось восстановить',
  'unreal-iostore-collision-preview': 'GLB коллизии Zen не прошёл проверку',
  'unreal-iostore-material-ambiguous': 'В Zen-пакете несколько корневых ресурсов',
  'unreal-iostore-material-unversioned': 'Для свойств материала нужна схема соответствующей версии Unreal',
  'unreal-iostore-material-property-layout': 'Сериализация свойств материала Zen пока не поддерживается',
  'unreal-iostore-material-layout': 'Структура материала Zen не прошла проверку',
  'unreal-iostore-material-property-count': 'Слишком много параметров в одном материале Zen',
  'unreal-iostore-material-limit': 'Достигнут лимит чтения материалов Zen',
  'unreal-iostore-material-io': 'Ошибка чтения материала Zen',
  'unreal-cooked-mesh-limit': 'Достигнут лимит экспорта геометрии',
  'unreal-cooked-material-layout': 'Структура cooked-материала не прошла проверку',
  'unreal-cooked-material-export-missing': 'Отсутствует связанный файл .uexp материала',
  'unreal-cooked-material-size': 'Блок свойств материала превышает лимит чтения',
  'unreal-cooked-material-read': 'Не удалось прочитать блок свойств материала',
  'unreal-cooked-material-budget': 'Достигнут лимит чтения cooked-материалов',
  'unreal-cooked-material-shader-data': 'Сохранены доступные параметры. Шейдерные данные требуют Unreal.',
  'unreal-cooked-packed-color-space': 'Карта каналов не помечена как линейная',
  'unreal-cooked-packed-format': 'Формат карты не содержит трёх подтверждённых каналов',
  'unreal-cooked-normal-ambiguous': 'Материал ссылается на несколько карт нормалей',
  'unreal-cooked-normal-unconfirmed': 'Карта нормалей не подтверждена ссылкой с UV0',
  'unreal-cooked-normal-missing': 'Не найдена извлечённая карта нормалей',
  'unreal-cooked-normal-format': 'Для карты нормалей не подтверждён формат BC5',
  'unreal-cooked-texture-layout': 'Не удалось прочитать структуру cooked Texture2D',
  'unreal-cooked-texture-ambiguous': 'В пакете несколько верхнеуровневых Texture2D',
  'unreal-cooked-texture-format': 'Формат cooked-текстуры не поддерживается',
  'unreal-cooked-texture-bc7-mode': 'Cooked-текстура содержит блок BC7 с недопустимым режимом',
  'unreal-cooked-texture-mip': 'Данные мип-уровня отсутствуют или повреждены',
  'unreal-cooked-texture-limit': 'Достигнут лимит декодирования текстур',
  'unreal-cooked-texture-io': 'Не удалось прочитать или записать файл текстуры',
  'unreal-cooked-texture-output': 'Сохранённый PNG не прошёл проверку',
  'unreal-cooked-audio-layout': 'Структура cooked SoundWave не прошла проверку',
  'unreal-cooked-audio-ambiguous': 'В пакете несколько верхнеуровневых SoundWave',
  'unreal-cooked-audio-platform': 'Сериализация SoundWave для этой платформы пока не поддерживается',
  'unreal-cooked-audio-format': 'Кодек SoundWave пока не поддерживается',
  'unreal-cooked-audio-bulk-layout': 'Формат блока SoundWave пока не поддерживается',
  'unreal-cooked-audio-bulk-range': 'Диапазон аудио выходит за границы связанного файла',
  'unreal-cooked-audio-bulk-unavailable': 'Отсутствует файл с данными SoundWave',
  'unreal-cooked-audio-limit': 'Достигнут лимит декодирования SoundWave',
  'unreal-cooked-audio-io': 'Не удалось прочитать или записать файл SoundWave',
  'unreal-cooked-audio-output': 'Аудиофайл из SoundWave не прошёл проверку',
  'unreal-loose-audio-budget': 'Достигнут лимит обработки cooked SoundWave',
  'unreal-loose-textures-unavailable': 'Декодер CUE4Parse недоступен для cooked-текстур',
  'unreal-loose-textures-budget': 'Достигнут лимит чтения отдельных cooked-пакетов',
  'unreal-loose-textures-space-limit': 'Недостаточно свободного места для декодирования cooked-текстур',
  'unreal-loose-textures-changed': 'Рабочая копия cooked-пакета изменилась',
  'unreal-loose-textures-protocol': 'Декодер не поддерживает отдельные cooked-пакеты',
  'unreal-loose-textures-decode-failed': 'Декодирование отдельных cooked-пакетов прервалось',
  'unreal-cooked-mesh-layout': 'Структура геометрии собранного пакета Unreal не прошла проверку',
  'unreal-cooked-mesh-ambiguous': 'В пакете несколько подходящих верхнеуровневых мешей',
  'unreal-cooked-mesh-buffers': 'Буферы геометрии недоступны или повреждены',
  'unreal-cooked-mesh-skin-buffers': 'Буферы скелетного меша недоступны или повреждены',
  'unreal-cooked-mesh-reference-unavailable': 'Не удалось проверить кости скелетного меша',
  'unreal-cooked-mesh-reference-mismatch': 'Кости в геометрии и опорной позе не совпадают',
  'unreal-cooked-mesh-io': 'Не удалось прочитать или записать геометрию',
  'unreal-cooked-mesh-output': 'Геометрия декодера не прошла проверку',
  'unreal-cooked-mesh-lods-incomplete': 'Часть уровней детализации недоступна',
  'unreal-cooked-mesh-render-data-only': 'Извлечена геометрия рендера и признаки секций. Данные коллизий остались в исходнике.',
  'unreal-cooked-mesh-tangent-quantized': 'Декодер уменьшил точность упакованных нормалей и тангенсов',
  'unreal-cooked-skeletal-mesh-morphs-cloth-and-profiles-omitted': 'Морфы, ткань и дополнительные профили весов остались в исходнике',
  'unreal-loose-meshes-unavailable': 'Декодер CUE4Parse недоступен для cooked-моделей',
  'unreal-loose-meshes-budget': 'Достигнут лимит обработки cooked-моделей',
  'unreal-loose-meshes-protocol': 'Декодер не поддерживает отдельные cooked-модели',
  'unreal-loose-meshes-space-limit': 'Недостаточно места для декодирования cooked-моделей',
  'unreal-loose-meshes-changed': 'Рабочая копия cooked-модели изменилась',
  'unreal-loose-meshes-decode-failed': 'Декодирование cooked-моделей прервалось',
  'unreal-editor-unavailable': 'Подходящий Unreal Editor не найден',
  'unreal-viewer-unavailable': 'UE Viewer не настроен',
  'unreal-source-mesh-time-budget': 'Достигнут лимит времени извлечения исходных мешей UE4',
  'unreal-source-mesh-timeout': 'Истекло время чтения исходного меша UE4',
  'unreal-source-mesh-worker-failed': 'Не удалось завершить декодирование исходного меша UE4',
  'unreal-source-mesh-layout': 'Структура исходного меша UE4 не поддерживается',
  'unreal-source-skeletal-mesh-layout': 'Геометрия или веса скелетного меша UE4 повреждены либо не поддерживаются',
  'unreal-source-skeletal-mesh-lod-layout': 'Поддерживается исходный скелетный меш UE4 с одним уровнем детализации',
  'unreal-source-skeletal-mesh-morphs-and-cloth-omitted': 'Морфы и данные симуляции ткани не включены в экспорт',
  'unreal-editor-animation-layout': 'Формат ключей анимации UE4 не поддерживается или данные повреждены',
  'unreal-editor-animation-retargeting': 'Аддитивные клипы и клипы с собственной позой ретаргетинга пока не поддерживаются',
  'unreal-editor-animation-skeleton-missing': 'Исходный скелет клипа не найден',
  'unreal-editor-animation-skeleton-mismatch': 'Ожидаемый скелет или ключи клипа не совпадают с исходным ригом',
  'unreal-editor-animation-limit': 'Достигнут лимит ключей или клипов анимации UE4',
  'unreal-editor-animation-bone-tracks-only': 'Экспортированы ключи костей. События и пользовательские кривые остались в исходнике',
  'unreal-source-mesh-invalid-model': 'Геометрия исходного меша UE4 не прошла проверку',
  'unreal-source-mesh-lods-need-build': 'В пакете отсутствует геометрия некоторых LOD',
  'unreal-source-mesh-material-graphs-not-extracted': 'Из исходного меша получены слоты и ссылки на материалы',
  'unreal-source-mesh-editor-build-not-applied': 'Восстановлена исходная геометрия UE4. Сборка меша редактором не выполнялась.',
  'unreal-source-collision-layout': 'Данные коллизии UE4 имеют неподдерживаемую структуру',
  'unreal-source-collision-partial': 'Некоторые формы коллизии не удалось восстановить',
  'unreal-source-collision-preview': 'GLB коллизии не прошёл проверку',
  'unreal-cooked-collision-layout': 'Структура BodySetup в cooked-пакете не поддерживается',
  'unreal-cooked-collision-export-missing': 'Для коллизии нужен связанный файл .uexp',
  'unreal-cooked-collision-read': 'Не удалось прочитать коллизию',
  'unreal-cooked-collision-size': 'Данные коллизии превышают допустимый размер',
  'unreal-cooked-collision-partial': 'Некоторые формы коллизии не удалось восстановить',
  'unreal-cooked-collision-preview': 'GLB коллизии не прошёл проверку',
  'unreal-cooked-collision-budget': 'Достигнут лимит обработки коллизий',
  'unreal-ue4-skeleton-layout': 'Формат скелета повреждён или пока не поддерживается',
  'unreal-ue4-skeleton-export-missing': 'Отсутствует файл .uexp со скелетом или позой меша',
  'unreal-ue4-skeleton-read': 'Не удалось прочитать данные скелета',
  'unreal-skeleton-count-limit': 'Достигнут лимит количества скелетов',
  'unreal-skeleton-size-limit': 'Достигнут лимит объёма данных скелетов',
  'unreal-skeleton-metadata-only': 'Сохранены кости и трансформации в исходной позе',
  'unreal-source-material-time-budget': 'Достигнут лимит времени чтения материалов UE4',
  'unreal-sound-cue-time-budget': 'Достигнут лимит времени чтения SoundCue',
  'unreal-sound-cue-layout': 'Структура графа SoundCue повреждена или не поддерживается',
  'unreal-sound-cue-unsupported-node': 'Часть узлов SoundCue сохранена без настроек',
  'unreal-sound-cue-no-root': 'В SoundCue отсутствует выходной узел',
  'unreal-sound-cue-external-settings': 'Внешние настройки звука и затухания требуют Unreal',
  'unreal-sound-cue-wave-reference': 'Ссылка SoundCue на SoundWave не подтверждена',
  'unreal-sound-cue-wave-missing': 'Связанный SoundWave отсутствует в выбранной папке',
  'unreal-sound-cue-wave-unavailable': 'Связанный SoundWave найден, но WAV недоступен',
  'unreal-sound-cue-no-waves': 'В графе SoundCue нет доступных ссылок на звук',
  'unreal-viewer-no-versioned-ue4-inputs': 'Нет пакетов с поддерживаемой версией UE4',
  'unreal-viewer-space-limit': 'Недостаточно места для декодирования UE4',
  'unreal-viewer-failed': 'UE Viewer завершился с ошибкой',
  'unreal-viewer-timeout': 'Истекло время декодирования UE4',
  'unreal-viewer-invalid-model': 'Модель UE Viewer не прошла проверку',
  'unreal-viewer-invalid-animation': 'Анимация UE Viewer не прошла проверку',
  'actorx-animation-requires-compatible-skeleton': 'Для использования PSA нужен совместимый скелет',
  'actorx-sampled-bone-tracks-only': 'Восстановлены ключи костей из PSA',
  'unreal-actorx-no-compatible-skeleton': 'В пакете не найден скелет с подходящей позой привязки',
  'unreal-actorx-ambiguous-skeleton': 'Клип подходит нескольким моделям с одинаковой позой привязки',
  'unreal-actorx-unsupported-tracks': 'Ключи или настройки PSA нельзя безопасно привязать к скелету',
  'unreal-actorx-duplicate-clip': 'Имя клипа уже используется в этой модели',
  'unreal-actorx-animation-limit': 'Достигнут лимит ключей или клипов анимации',
  'unreal-animation-model-size-limit': 'Модель с анимациями превышает лимит glTF',
  'unreal-animated-derivative-fallback': 'Анимации сохранились в glTF. Blender экспортировал вариант без добавленных клипов.',
  'unreal-viewer-original-gltf-has-no-material-maps': 'Исходный glTF содержит только геометрию и данные меша',
  'unreal-viewer-texture-exported-from-decoded-mip': 'PNG восстановлен из доступного мип-уровня Unreal',
  'unreal-material-preview-approximate': 'Текстуры восстановлены по параметрам. Отображение может отличаться от Unreal.',
  'unreal-material-model-size-limit': 'Модель с описанием материалов превышает лимит glTF',
  'unreal-material-conversion-fallback': 'Blender конвертировал модель без восстановленных текстур',
  'unreal-packed-material-ambiguous': 'Указано несколько карт или схем упаковки каналов',
  'unreal-packed-material-unconfirmed': 'Карта каналов не подтверждена параметрами Unreal',
  'unreal-packed-material-missing': 'Карта каналов не найдена',
  'unreal-packed-material-image-unsupported': 'Формат PNG карты каналов не поддерживается',
  'shader-graph-not-reconstructed': 'Граф шейдера не восстановлен',
  'texture-color-space-from-parameter-role': 'Цветовое пространство определено по роли параметра',
  'normal-orientation-and-packed-channels-unverified': 'Ориентация нормалей и упаковка каналов требуют проверки',
  'normal-orientation-unverified': 'Ориентация карты нормалей требует проверки',
  'unreal-opacity-mask-neutral-color': 'Маска прозрачности восстановлена с нейтральным цветом',
  'unreal-opacity-mask-unresolved': 'Вход маски прозрачности не удалось связать с текстурой',
  'unreal-packed-shader-operations-unverified': 'Операции шейдера над каналами карты не восстановлены',
  'unreal-version-unavailable': 'Запрошенная версия Unreal недоступна',
  'unreal-editor-version-unsupported': 'Версия Unreal Editor не поддерживается',
  'unreal-companion-orphan': 'Отсутствует связанный пакет Unreal',
  'unreal-package-companion-ambiguous': 'Несколько исходных пакетов для одних файлов данных',
  'unreal-use-container-import': 'Контейнер можно проанализировать отдельно',
}

const artifactRoles = {
  prefab: 'Префаб', component: 'Компонент', mesh: 'Меш',
  animation: 'Анимация', texture: 'Текстура', material: 'Материал', audio: 'Аудио',
  model: 'Модель', 'skeletal-model': 'Модель со скелетом', skeleton: 'Скелет', 'material-source': 'Свойства материала',
  'preview-texture': 'Карта каналов для предпросмотра',
  'actorx-settings': 'Настройки PSA', 'animation-buffer': 'Ключи анимации',
  'collision-shapes': 'Данные коллизии', 'collision-preview': 'Предпросмотр коллизии',
  'sound-cue': 'Граф SoundCue',
  'skeleton-reference': 'Исходная поза меша',
}

export const describeIssue = issue => packageIssues[issue] ?? issue

export function soundWaveSummary(audio, label) {
  return [label, audio.converted && 'Готово ' + audio.converted,
    audio.skipped && 'Пропущено ' + audio.skipped, audio.failed && 'Ошибок ' + audio.failed,
    audio.issue && describeIssue(audio.issue)].filter(Boolean).join(' · ')
}

export function cookedMeshSummary(meshes, version = 'UE4.27') {
  return ['Модели cooked ' + version,
    meshes.meshes && 'Моделей · ' + meshes.meshes,
    meshes.skeletalMeshes && 'Скелетных · ' + meshes.skeletalMeshes,
    meshes.gltf && 'LOD · ' + meshes.gltf,
    meshes.texturedGltf && 'С текстурами · ' + meshes.texturedGltf,
    meshes.missingLods && 'Недоступных LOD · ' + meshes.missingLods,
    meshes.derivatives?.fbx && meshes.derivatives.fbx + ' FBX',
    meshes.derivatives?.glb && meshes.derivatives.glb + ' GLB',
    meshes.collision?.shapes && 'Форм коллизии · ' + meshes.collision.shapes,
    meshes.collision?.incomplete && 'Неполных коллизий · ' + meshes.collision.incomplete,
    meshes.collision?.issue && describeIssue(meshes.collision.issue),
    meshes.skipped && 'Пропущено · ' + meshes.skipped,
    meshes.failed && 'Ошибок · ' + meshes.failed,
    meshes.issue && describeIssue(meshes.issue)].filter(Boolean).join(' · ')
}

export function cookedMaterialMapLabels(materials) {
  return [materials.normalMaterials && 'С картой нормалей · ' + materials.normalMaterials,
    materials.packedMaterials && 'С картой AO/roughness/metallic · ' + materials.packedMaterials]
}

export function skeletonSummary(rigs) {
  return ['Скелеты UE4', rigs.skeletons && 'Скелетов · ' + rigs.skeletons,
    rigs.meshReferencePoses && 'Поз мешей · ' + rigs.meshReferencePoses,
    rigs.linked && 'Подтверждённых связей · ' + rigs.linked,
    rigs.incomplete && 'Недоступных · ' + rigs.incomplete,
    rigs.issue && describeIssue(rigs.issue)].filter(Boolean).join(' · ')
}

export function assetLabel(asset) {
  const atlas = asset.sprite?.packed && `, атлас #${asset.sprite.packed.atlasPathId}`
  const sprite = asset.sprite && `Спрайт ${asset.width} × ${asset.height} (текстура #${asset.sprite.texturePathId}${atlas || ''})`
  const audio = asset.audio && `PCM 16 бит, ${asset.audio.sampleRate} Гц, ${asset.audio.channels} кан.`
  const material = asset.material && (asset.material.shaderName ? 'Материал ' + asset.material.shaderName :
    asset.material.profile === 'standard' ? 'Материал Standard' : 'Привязки материала')
  const skin = asset.skin && `Костей ${asset.skin.joints}, влияний до ${asset.skin.maxInfluences}`
  const clips = asset.clips?.length && 'Клипов ' + asset.clips.length
  const animation = asset.animation && `Кривых ${asset.animation.tracks}, ключей ${asset.animation.keys}`
  const texture = !sprite && asset.textureEncoding && asset.width > 0 && asset.height > 0 && `${asset.width} × ${asset.height}`
  return asset.sourcePath ?? asset.path ?? [asset.name, sprite, audio, material, skin, clips, animation, asset.textureEncoding?.toUpperCase(),
    texture, asset.textureStorage === 'companion' && 'Внешние данные',
    [asset.member, asset.pathId].filter(Boolean).join(' #')].filter(Boolean).join(' · ')
}

const unityPreviewMaterials = {
  bound: 'Материалы восстановлены в GLB',
  partial: 'Материалы восстановлены в GLB частично',
  ambiguous: 'Разные префабы назначают этому мешу разные материалы',
  unresolved: 'Ссылки Unity на материалы не удалось прочитать',
  unavailable: 'Для этих материалов нет поддерживаемого предпросмотра',
  'slot-count': 'Число материалов не совпадает с числом частей меша',
}

export function appendManifest({ details, record, json, element, button, assetStatus, selectAsset }) {
  const list = element('ul')
  const more = button('Показать файлы', () => void load())
  let offset = 0
  let loading = false
  async function load() {
    if (loading) return
    loading = more.disabled = true
    try {
      const page = await json('/api/index/jobs/' + record.id + '/manifest?offset=' + offset)
      for (const [index, asset] of page.assets.entries()) {
        const name = assetLabel(asset)
        const ordinal = offset + index
        const row = element('li', name + ' · ' + (assetStatus[asset.status] ?? asset.status))
        const recovery = recoveryLabel(page.recovery?.[index])
        if (recovery) row.append(element('p', recovery))
        if (asset.sourceRetired) row.append(element('p', 'Служебная копия исходника удалена.'))
        const issues = [...new Set([asset.issue, ...(asset.issues ?? [])])].filter(issue => /^(unity|unreal)-/.test(issue))
        if (issues.length) row.append(element('p', issues.map(describeIssue).join(' · ')))
        if (Array.isArray(asset.missingLods) && asset.missingLods.length) {
          row.append(element('p', 'Недоступные LOD · ' + asset.missingLods.join(', ')))
        }
        if (asset.materialDescription) {
          const { path, shader } = asset.materialDescription
          row.append(element('p', ['Привязки материала', shader, path].filter(Boolean).join(' · ')))
        }
        const materialPreview = unityPreviewMaterials[asset.materialPreview]
        if (materialPreview) row.append(element('p', materialPreview))
        if (asset.unboundClips) row.append(element('p', 'Клипов без привязки к этому мешу · ' + asset.unboundClips))
        for (const detail of unityMaterialDetails(asset)) row.append(element('p', detail))
        if (asset.soundCue) row.append(element('p', 'Связанных WAV · ' + asset.soundCue.linkedWaves))
        const artifacts = [asset.artifact, ...(asset.exports ?? [])].filter(item => item && item.format !== 'meta')
        if (artifacts.length) {
          const results = element('ul')
          for (const item of artifacts) {
            const role = item.method === 'unreal-normal-map' ? 'Карта нормалей OpenGL' :
              item.method === 'unreal-opacity-mask' ? 'Текстура с маской прозрачности' : artifactRoles[item.role]
            const label = role && [role, item.name].filter(Boolean).join(' ')
            results.append(element('li', [
              item.format.toUpperCase(), label, artifactStatus[item.status] ?? item.status, item.path,
              item.width && item.height && `${item.width} × ${item.height}`,
              item.bones && `Костей ${item.bones}`,
              item.method === 'unreal-editor-animation' && `Кадров ${item.frames}`,
              Number.isInteger(item.mip) && `Мип ${item.mip}`,
              item.audio?.bits && `PCM ${item.audio.bits} бит, ${item.audio.sampleRate} Гц, ${item.audio.channels} кан.`,
              ...[item.issue, ...(item.issues ?? [])].filter(Boolean).map(describeIssue),
            ].filter(Boolean).join(' · ')))
          }
          row.append(results)
        }
        if (selectAsset && (asset.output || asset.metadata || asset.preview || asset.materialDescription ||
            asset.artifact?.path || asset.exports?.some(item => item.path))) {
          const actions = element('div')
          actions.className = 'index-toolbar'
          actions.append(button('Выбрать для экспорта', () => selectAsset(ordinal, name)))
          row.append(actions)
        }
        list.append(row)
      }
      if (page.nextOffset === null) more.remove()
      else {
        offset = page.nextOffset
        more.textContent = 'Показать ещё'
      }
    } catch (error) {
      more.textContent = 'Повторить загрузку файлов'
      more.title = error.message
    } finally {
      loading = more.disabled = false
    }
  }
  details.append(list, more)
}
