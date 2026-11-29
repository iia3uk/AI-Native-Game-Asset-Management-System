export const commonIssues = {
  'fbx-occlusion-unsupported': [
    'Карта затенения сохранена в GLB',
    'Occlusion map retained in GLB',
  ],
  'fbx-texture-sampling': [
    'Часть параметров выборки текстур сохранена в GLB',
    'Some texture sampling settings are retained in GLB',
  ],
  'fbx-material-channel-unavailable': [
    'Часть каналов материала сохранена в GLB',
    'Some material channels are retained in GLB',
  ],
  'fbx-alpha-cutoff': [
    'Порог отсечения прозрачности сохранён в GLB',
    'Alpha cutoff retained in GLB',
  ],
  'fbx-alpha-blend-model': [
    'Исходный режим смешивания описан в GLB и отчёте',
    'The original blend mode is described in the GLB and report',
  ],
  'fbx-double-sided-model': [
    'Исходное отсечение сторон описано в GLB и отчёте',
    'The original face culling is described in the GLB and report',
  ],
  'fbx-secondary-uv-binding': [
    'Привязки текстур к дополнительным UV-каналам сохранены в GLB',
    'Bindings to additional UV channels are retained in GLB',
  ],
  'fbx-unlit-shading': [
    'Режим материала без освещения описан в GLB',
    'The unlit material mode is described in GLB',
  ],
  'fbx-detail-baked': [
    'Детализация запечена в карты, исходные слои доступны среди файлов импорта',
    'Detail is baked into maps. The original layers are available among the imported files.',
  ],
  'fbx-specular-model': [
    'Модель отражений Standard Specular описана в GLB',
    'The Standard Specular reflection model is described in GLB',
  ],
  'metadata-guid-invalid': [
    'Неверный GUID в файле .meta',
    'Invalid GUID in .meta file',
  ],
  'unity-material-yaml-unrecognized': [
    'Не удалось разобрать описание материала Unity',
    'Could not read the Unity material description',
  ],
  'unity-model-remap-limit': [
    'Достигнут лимит размера модели или переназначений материалов FBX',
    'The FBX exceeds the model size or material remap limit',
  ],
  'unity-model-remap-slot-unavailable': [
    'Слот переназначенного материала FBX отсутствует или неоднозначен',
    'The remapped FBX material slot is missing or ambiguous',
  ],
  'unity-model-remap-material-unavailable': [
    'Назначенный в Unity материал отсутствует или требует дополнительной обработки',
    'The material assigned in Unity is missing or requires further processing',
  ],
  'unity-prefab-limit': [
    'Префаб превышает лимит размера для восстановления материалов',
    'The Prefab exceeds the size limit for material restoration',
  ],
  'unity-prefab-slot-unavailable': [
    'Слот материала префаба отсутствует или неоднозначен',
    'The Prefab material slot is missing or ambiguous',
  ],
  'unity-prefab-material-unavailable': [
    'Назначенный материал префаба требует дополнительной обработки',
    'The assigned Prefab material requires further processing',
  ],
  'unity-material-output-limit': [
    'Достигнут лимит описаний материалов',
    'Material description limit reached',
  ],
  'unity-version-unavailable': [
    'Запрошенная версия Unity недоступна',
    'Requested Unity version unavailable',
  ],
  'unity-editor-unavailable': [
    'Подходящий Unity Editor не найден',
    'A suitable Unity Editor was not found',
  ],
  'unity-editor-timeout': [
    'Истекло время ожидания Unity Editor',
    'Unity Editor timed out',
  ],
  'unity-editor-failed': [
    'Ошибка запуска или работы Unity Editor',
    'Unity Editor failed to start or process the asset',
  ],
  'unity-serialization-excluded': [
    'Формат или компоненты файла исключены из импорта в Unity',
    'The file format or components are excluded from Unity import',
  ],
  'unity-prefab-text-layout': [
    'Структура текстового Prefab требует обработки в Unity',
    'The text Prefab layout requires Unity processing',
  ],
  'unity-prefab-components-unsupported': [
    'В Prefab есть компоненты, которые требуют обработки в Unity',
    'The Prefab contains components that require Unity processing',
  ],
  'unity-prefab-instance-layout': [
    'Структура вложенного Prefab требует обработки в Unity',
    'The nested Prefab layout requires Unity processing',
  ],
  'unity-prefab-instance-reference': [
    'Не удалось подтвердить ссылку на экземпляр Prefab или его объект',
    'An instance or its object reference could not be verified',
  ],
  'unity-prefab-instance-override': [
    'Переопределение экземпляра Prefab требует обработки в Unity',
    'A Prefab instance override requires Unity processing',
  ],
  'unity-prefab-mesh-reference': [
    'В пакете отсутствует подходящий текстовый Mesh с указанным GUID и ID',
    'The package lacks a supported text Mesh with the referenced GUID and file ID',
  ],
  'unity-prefab-mesh-layout': [
    'Формат геометрии требует обработки в Unity',
    'The mesh layout requires Unity processing',
  ],
  'unity-prefab-skin-layout': [
    'Формат матриц привязки или весов костей требует обработки в Unity',
    'The inverse bind or skin weight layout requires Unity processing',
  ],
  'unity-prefab-skin-reference': [
    'Не удалось подтвердить кости и порядок их привязки',
    'The bones or their binding order could not be verified',
  ],
  'unity-prefab-animation-layout': [
    'Формат клипа требует обработки в Unity',
    'The clip layout requires Unity processing',
  ],
  'unity-prefab-animation-reference': [
    'Не удалось подтвердить клип или его целевой объект',
    'The clip or its target object could not be verified',
  ],
  'unity-prefab-dynamic-collision': [
    'Коллизии скелетного или анимированного Prefab требуют отдельной настройки в Defold',
    'Skinned or animated Prefab colliders require separate setup in Defold',
  ],
  'unity-prefab-material-unsupported': [
    'Материал или связанная текстура требуют обработки в Unity',
    'A material or its linked texture requires Unity processing',
  ],
  'unity-prefab-geometry-limit': [
    'Превышен лимит геометрии для прямого импорта Prefab',
    'The Prefab exceeds the direct import geometry limit',
  ],
  'unity-prefab-invalid-glb': [
    'Созданный GLB не прошёл проверку',
    'The generated GLB failed validation',
  ],
  'unity-prefab-no-static-model': [
    'В Prefab нет подходящей статической модели',
    'The Prefab has no supported static model',
  ],
  'unity-prefab-collision-partial': [
    'Часть исходных коллайдеров требует проверки',
    'Some authored colliders require review',
  ],
  'unity-texture-png-unavailable': [
    'Unity не смогла сохранить эту текстуру в PNG',
    'Unity could not save this texture as PNG',
  ],
  'unity-animation-requires-target-rig': [
    'Для анимации требуется исходный риг',
    'Animation requires the source rig',
  ],
  'unity-synthetic-animation-hierarchy': [
    'Иерархия анимации восстановлена по путям объектов',
    'Animation hierarchy reconstructed from object paths',
  ],
  'unity-bundle-type-tree': [
    'Для объекта отсутствует поддерживаемая схема Unity',
    'No supported Unity schema is available for this object',
  ],
  'unity-bundle-animation-layout': [
    'Тип кривых или формат анимации Unity не поддерживается',
    'Unsupported Unity animation format or curve type',
  ],
  'unity-bundle-animation-curve': [
    'Кривая Unity повреждена или использует неподдерживаемые параметры',
    'The Unity curve is invalid or uses unsupported settings',
  ],
  'unity-bundle-animation-stream': [
    'Поток ключей Unity повреждён или имеет неподдерживаемую структуру',
    'The Unity key stream is malformed or has an unsupported layout',
  ],
  'unity-bundle-animation-binding': [
    'Анимация управляет неподдерживаемым свойством Unity',
    'The animation targets an unsupported Unity property',
  ],
  'unity-bundle-animation-path': [
    'Путь цели анимации Unity неоднозначен или повреждён',
    'The Unity animation target path is invalid or ambiguous',
  ],
  'unity-bundle-animation-interpolation': [
    'Интерполяцию Unity нельзя сохранить в GLB для этого клипа',
    'Unity interpolation could not be represented in GLB for this clip',
  ],
  'unity-bundle-animation-quaternion': [
    'Ключ поворота Unity повреждён или нарушает непрерывность',
    'A Unity rotation key is invalid or breaks continuity',
  ],
  'unity-bundle-animation-value': [
    'Значение ключа Unity выходит за границы поддержки',
    'A Unity key value is out of the supported range',
  ],
  'unity-bundle-animation-limit': [
    'Достигнут лимит длительности или числа ключей анимации Unity',
    'Unity animation duration or key limit reached',
  ],
  'unity-bundle-animation-output': [
    'Файл кривых Unity не прошёл проверку',
    'The Unity curve file failed validation',
  ],
  'unity-bundle-animation-fbx-input': [
    'Данные анимации для FBX не прошли проверку',
    'Animation data failed validation for FBX',
  ],
  'unity-bundle-animation-fbx-sample-limit': [
    'Кубические кривые Unity превысили лимит выборки для FBX',
    'Unity cubic curves exceeded the FBX sampling limit',
  ],
  'fbx-animation-sampling-unsupported': [
    'Эта версия Blender не сохранила дополнительные точки анимации FBX',
    'This Blender version omitted additional FBX animation samples',
  ],
  'unity-bundle-skin-object-layout': [
    'Структура объекта скелета Unity не поддерживается',
    'Unsupported Unity skeleton object layout',
  ],
  'unity-bundle-skin-rig-missing': [
    'Для меша отсутствует связанный SkinnedMeshRenderer',
    'The mesh has no associated SkinnedMeshRenderer',
  ],
  'unity-bundle-skin-rig-ambiguous': [
    'Несколько рендеров назначают мешу разные скелеты',
    'Several renderers assign different skeletons to the mesh',
  ],
  'unity-bundle-skin-rig-reference': [
    'Ссылка на кость или объект скелета Unity недоступна',
    'A Unity skeleton object or bone reference is unavailable',
  ],
  'unity-bundle-skin-rig-hierarchy': [
    'Иерархия скелета Unity неполная или повреждена',
    'Unity skeleton hierarchy is incomplete or malformed',
  ],
  'unity-bundle-skin-bone-limit': [
    'Количество костей выходит за пределы поддержки',
    'Bone count is out of the supported range',
  ],
  'unity-bundle-skin-bind-count': [
    'Количество костей расходится с числом матриц привязки',
    'Bone count differs from the number of bind matrices',
  ],
  'unity-bundle-skin-bind-matrix': [
    'Матрица привязки кости Unity повреждена',
    'A Unity bone bind matrix is invalid',
  ],
  'unity-bundle-skin-transform': [
    'Преобразование объекта скелета Unity повреждено',
    'A Unity skeleton object transform is invalid',
  ],
  'unity-bundle-skin-weight-layout': [
    'Структура весов Unity не поддерживается или повреждена',
    'Unity skin weights have an unsupported or invalid layout',
  ],
  'unity-bundle-skin-influence-limit': [
    'Меш использует больше восьми влияний на вершину',
    'The mesh uses more than eight influences per vertex',
  ],
  'unity-bundle-skin-weight-value': [
    'Вес вершины скелета Unity повреждён',
    'A Unity skin weight is invalid',
  ],
  'unity-bundle-skin-joint': [
    'Индекс кости вне диапазона или повторяется у одной вершины',
    'A bone index is out of range or repeated for a vertex',
  ],
  'unity-bundle-texture-format': [
    'Кодек текстуры Unity не поддерживается',
    'Unsupported Unity texture codec',
  ],
  'unity-bundle-texture-shape': [
    'Поддерживаются одиночные двумерные текстуры',
    'Only individual 2D textures are supported',
  ],
  'unity-bundle-texture-dimensions': [
    'Превышен предел размера текстуры или атласа спрайтов',
    'Texture or sprite atlas dimensions exceed the limit',
  ],
  'unity-bundle-output-limit': [
    'Для извлечения в полном разрешении недостаточно бюджета задачи',
    'The processing budget is too small for full-resolution extraction',
  ],
  'unity-bundle-texture-size': [
    'Данных текстуры недостаточно',
    'Insufficient texture data',
  ],
  'unity-bundle-texture-bc7-mode': [
    'Некорректный блок текстуры BC7',
    'Invalid BC7 texture block',
  ],
  'unity-bundle-texture-stream-path': [
    'Текстура ссылается на недопустимый источник данных',
    'The texture refers to an invalid data source',
  ],
  'unity-bundle-texture-stream-missing': [
    'Источник данных текстуры отсутствует',
    'Texture data source missing',
  ],
  'unity-bundle-texture-stream-range': [
    'Данные текстуры выходят за границы источника',
    'Texture data extends beyond the source',
  ],
  'unity-bundle-sprite-atlas': [
    'Атлас спрайта недоступен в этом разделе Unity',
    'Sprite atlas unavailable in this Unity section',
  ],
  'unity-bundle-sprite-atlas-key': [
    'В атласе отсутствует однозначная запись для спрайта',
    'The atlas lacks a unique entry for this sprite',
  ],
  'unity-bundle-sprite-atlas-variant': [
    'Варианты атласов и спрайты с изменённым масштабом не поддерживаются',
    'Atlas variants and scaled sprites are unsupported',
  ],
  'unity-bundle-sprite-atlas-container': [
    'Атлас хранит разметку, отдельные спрайты и текстура обрабатываются в своих строках',
    'The atlas stores layout data. Sprite and texture rows show their own processing results.',
  ],
  'unity-bundle-sprite-packing': [
    'Способ упаковки спрайта не поддерживается',
    'Unsupported sprite packing method',
  ],
  'unity-bundle-sprite-alpha': [
    'Раздельный альфа-канал спрайта не поддерживается',
    'Separate sprite alpha is unsupported',
  ],
  'unity-bundle-sprite-texture-reference': [
    'Текстура спрайта недоступна в этом разделе Unity',
    'Sprite texture unavailable in this Unity section',
  ],
  'unity-bundle-sprite-rect': [
    'Область спрайта выходит за границы текстуры или задана дробными координатами',
    'The sprite rectangle is out of bounds or uses fractional coordinates',
  ],
  'unity-bundle-audio-resource': [
    'В клипе отсутствует ссылка на аудиоданные',
    'The clip has no audio data reference',
  ],
  'unity-bundle-audio-stream-path': [
    'Клип ссылается на недопустимый источник аудиоданных',
    'The clip refers to an invalid audio data source',
  ],
  'unity-bundle-audio-stream-missing': [
    'Источник аудиоданных отсутствует',
    'Audio data source missing',
  ],
  'unity-bundle-audio-stream-range': [
    'Аудиоданные выходят за границы источника',
    'Audio data extends beyond the source',
  ],
  'unity-bundle-audio-bank-format': [
    'Версия банка аудиоданных не поддерживается',
    'Unsupported audio bank version',
  ],
  'unity-bundle-audio-codec': [
    'Для аудио Unity поддерживается PCM 16 бит',
    'Unity audio supports 16-bit PCM',
  ],
  'unity-bundle-audio-bank-layout': [
    'Структура банка аудиоданных не поддерживается',
    'Unsupported audio bank layout',
  ],
  'unity-bundle-audio-bank-size': [
    'Данных банка недостаточно или его размер повреждён',
    'Audio bank data is incomplete or its size is invalid',
  ],
  'unity-bundle-audio-metadata': [
    'Параметры клипа расходятся с аудиоданными',
    'Clip settings differ from the audio data',
  ],
  'unity-bundle-audio-size': [
    'WAV превышает лимит 32 МБ',
    'WAV exceeds the 32 MB limit',
  ],
  'unity-bundle-audio-output': [
    'Экспортированный WAV не прошёл проверку',
    'Exported WAV failed validation',
  ],
}
