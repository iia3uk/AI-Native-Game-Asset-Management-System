export const unrealIssues = {
  'unreal-cooked-mesh-limit': [
    'Достигнут лимит экспорта геометрии',
    'Geometry export limit reached',
  ],
  'unreal-cooked-material-layout': [
    'Структура cooked-материала не прошла проверку',
    'Cooked material layout failed validation',
  ],
  'unreal-cooked-material-export-missing': [
    'Отсутствует связанный файл .uexp материала',
    'The material\'s .uexp companion is missing',
  ],
  'unreal-cooked-material-size': [
    'Блок свойств материала превышает лимит чтения',
    'Material property data exceeds the read limit',
  ],
  'unreal-cooked-material-read': [
    'Не удалось прочитать блок свойств материала',
    'Could not read the material properties',
  ],
  'unreal-cooked-material-budget': [
    'Достигнут лимит чтения cooked-материалов',
    'Cooked material read limit reached',
  ],
  'unreal-cooked-material-shader-data': [
    'Сохранены доступные параметры. Шейдерные данные требуют Unreal.',
    'Available parameters were retained. Shader data requires Unreal.',
  ],
  'unreal-cooked-packed-color-space': [
    'Карта каналов не помечена как линейная',
    'The packed map is not marked as linear',
  ],
  'unreal-cooked-packed-format': [
    'Формат карты не содержит трёх подтверждённых каналов',
    'The packed map format lacks three verified channels',
  ],
  'unreal-cooked-normal-ambiguous': [
    'Материал ссылается на несколько карт нормалей',
    'The material refers to several normal maps',
  ],
  'unreal-cooked-normal-unconfirmed': [
    'Карта нормалей не подтверждена ссылкой с UV0',
    'A normal map reference to UV0 was not verified',
  ],
  'unreal-cooked-normal-missing': [
    'Не найдена извлечённая карта нормалей',
    'The extracted normal map could not be found',
  ],
  'unreal-cooked-normal-format': [
    'Для карты нормалей не подтверждён формат BC5',
    'BC5 encoding could not be confirmed for the normal map',
  ],
  'unreal-cooked-texture-layout': [
    'Не удалось прочитать структуру cooked Texture2D',
    'Could not read the cooked Texture2D layout',
  ],
  'unreal-cooked-texture-ambiguous': [
    'В пакете несколько верхнеуровневых Texture2D',
    'The package contains several top-level Texture2D objects',
  ],
  'unreal-cooked-texture-format': [
    'Формат cooked-текстуры не поддерживается',
    'Unsupported cooked texture format',
  ],
  'unreal-cooked-texture-bc7-mode': [
    'Cooked-текстура содержит блок BC7 с недопустимым режимом',
    'The cooked texture contains a BC7 block with an invalid mode',
  ],
  'unreal-cooked-texture-mip': [
    'Данные мип-уровня отсутствуют или повреждены',
    'Mip data is missing or malformed',
  ],
  'unreal-cooked-texture-limit': [
    'Достигнут лимит декодирования текстур',
    'Texture decoding limit reached',
  ],
  'unreal-cooked-texture-io': [
    'Не удалось прочитать или записать файл текстуры',
    'Could not read or write the texture file',
  ],
  'unreal-cooked-texture-output': [
    'Сохранённый PNG не прошёл проверку',
    'The saved PNG failed validation',
  ],
  'unreal-cooked-audio-layout': [
    'Структура cooked SoundWave не прошла проверку',
    'Cooked SoundWave layout failed validation',
  ],
  'unreal-cooked-audio-ambiguous': [
    'В пакете несколько верхнеуровневых SoundWave',
    'The package contains several top-level SoundWave objects',
  ],
  'unreal-cooked-audio-platform': [
    'Сериализация SoundWave для этой платформы пока не поддерживается',
    'Unsupported SoundWave serialization for this platform',
  ],
  'unreal-cooked-audio-format': [
    'Кодек SoundWave пока не поддерживается',
    'Unsupported SoundWave codec',
  ],
  'unreal-cooked-audio-bulk-layout': [
    'Формат блока SoundWave пока не поддерживается',
    'Unsupported SoundWave data block format',
  ],
  'unreal-cooked-audio-bulk-range': [
    'Диапазон аудио выходит за границы связанного файла',
    'Audio data extends beyond its companion file',
  ],
  'unreal-cooked-audio-bulk-unavailable': [
    'Отсутствует файл с данными SoundWave',
    'SoundWave data file missing',
  ],
  'unreal-cooked-audio-limit': [
    'Достигнут лимит декодирования SoundWave',
    'SoundWave decoding limit reached',
  ],
  'unreal-cooked-audio-io': [
    'Не удалось прочитать или записать файл SoundWave',
    'Could not read or write the SoundWave file',
  ],
  'unreal-cooked-audio-output': [
    'Аудиофайл из SoundWave не прошёл проверку',
    'Exported audio failed validation',
  ],
  'unreal-loose-audio-budget': [
    'Достигнут лимит обработки cooked SoundWave',
    'Cooked SoundWave processing limit reached',
  ],
  'unreal-loose-textures-unavailable': [
    'Декодер CUE4Parse недоступен для cooked-текстур',
    'The CUE4Parse decoder is unavailable for cooked textures',
  ],
  'unreal-loose-textures-budget': [
    'Достигнут лимит чтения отдельных cooked-пакетов',
    'Loose cooked package read limit reached',
  ],
  'unreal-loose-textures-space-limit': [
    'Недостаточно свободного места для декодирования cooked-текстур',
    'Insufficient space for cooked texture decoding',
  ],
  'unreal-loose-textures-changed': [
    'Рабочая копия cooked-пакета изменилась',
    'The staged cooked package changed',
  ],
  'unreal-loose-textures-protocol': [
    'Декодер не поддерживает отдельные cooked-пакеты',
    'The decoder cannot read loose cooked packages',
  ],
  'unreal-loose-textures-decode-failed': [
    'Декодирование отдельных cooked-пакетов прервалось',
    'Loose cooked package decoding was interrupted',
  ],
  'unreal-cooked-mesh-layout': [
    'Структура геометрии собранного пакета Unreal не прошла проверку',
    'Cooked Unreal geometry layout failed validation',
  ],
  'unreal-cooked-mesh-ambiguous': [
    'В пакете несколько подходящих верхнеуровневых мешей',
    'The package contains several matching top-level meshes',
  ],
  'unreal-cooked-mesh-buffers': [
    'Буферы геометрии недоступны или повреждены',
    'Geometry buffers are unavailable or malformed',
  ],
  'unreal-cooked-mesh-skin-buffers': [
    'Буферы скелетного меша недоступны или повреждены',
    'Skinned mesh buffers are unavailable or malformed',
  ],
  'unreal-cooked-mesh-reference-unavailable': [
    'Не удалось проверить кости скелетного меша',
    'Could not verify the skinned mesh bones',
  ],
  'unreal-cooked-mesh-reference-mismatch': [
    'Кости в геометрии и опорной позе не совпадают',
    'Geometry bones differ from the reference pose',
  ],
  'unreal-cooked-mesh-io': [
    'Не удалось прочитать или записать геометрию',
    'Could not read or write geometry',
  ],
  'unreal-cooked-mesh-output': [
    'Геометрия декодера не прошла проверку',
    'Decoded geometry failed validation',
  ],
  'unreal-cooked-mesh-lods-incomplete': [
    'Часть уровней детализации недоступна',
    'Some LODs are unavailable',
  ],
  'unreal-cooked-mesh-render-data-only': [
    'Извлечена геометрия рендера и признаки секций. Данные коллизий остались в исходнике.',
    'Render geometry and section data were extracted. Collision data remains in the source.',
  ],
  'unreal-cooked-mesh-tangent-quantized': [
    'Декодер уменьшил точность упакованных нормалей и тангенсов',
    'The decoder reduced the precision of packed normals and tangents',
  ],
  'unreal-cooked-skeletal-mesh-morphs-cloth-and-profiles-omitted': [
    'Морфы, ткань и дополнительные профили весов остались в исходнике',
    'Morphs, cloth and additional weight profiles remain in the source',
  ],
  'unreal-loose-meshes-unavailable': [
    'Декодер CUE4Parse недоступен для cooked-моделей',
    'The CUE4Parse decoder is unavailable for cooked models',
  ],
  'unreal-loose-meshes-budget': [
    'Достигнут лимит обработки cooked-моделей',
    'Cooked model processing limit reached',
  ],
  'unreal-loose-meshes-protocol': [
    'Декодер не поддерживает отдельные cooked-модели',
    'The decoder cannot read loose cooked models',
  ],
  'unreal-loose-meshes-space-limit': [
    'Недостаточно места для декодирования cooked-моделей',
    'Insufficient space for cooked model decoding',
  ],
  'unreal-loose-meshes-changed': [
    'Рабочая копия cooked-модели изменилась',
    'The staged cooked model changed',
  ],
  'unreal-loose-meshes-decode-failed': [
    'Декодирование cooked-моделей прервалось',
    'Cooked model decoding was interrupted',
  ],
  'unreal-editor-unavailable': [
    'Подходящий Unreal Editor не найден',
    'A suitable Unreal Editor was not found',
  ],
  'unreal-viewer-unavailable': [
    'UE Viewer не настроен',
    'UE Viewer is not configured',
  ],
  'unreal-source-mesh-time-budget': [
    'Достигнут лимит времени извлечения исходных мешей UE4',
    'UE4 source mesh extraction time limit reached',
  ],
  'unreal-source-mesh-timeout': [
    'Истекло время чтения исходного меша UE4',
    'Reading the UE4 source mesh timed out',
  ],
  'unreal-source-mesh-worker-failed': [
    'Не удалось завершить декодирование исходного меша UE4',
    'The UE4 source mesh could not be fully decoded',
  ],
  'unreal-source-mesh-layout': [
    'Структура исходного меша UE4 не поддерживается',
    'Unsupported UE4 source mesh layout',
  ],
  'unreal-source-skeletal-mesh-layout': [
    'Геометрия или веса скелетного меша UE4 повреждены либо не поддерживаются',
    'UE4 skeletal mesh geometry or weights are malformed or unsupported',
  ],
  'unreal-source-skeletal-mesh-lod-layout': [
    'Поддерживается исходный скелетный меш UE4 с одним уровнем детализации',
    'UE4 source skeletal meshes are supported with one LOD',
  ],
  'unreal-source-skeletal-mesh-morphs-and-cloth-omitted': [
    'Морфы и данные симуляции ткани не включены в экспорт',
    'The export omits morphs and cloth simulation data',
  ],
  'unreal-editor-animation-layout': [
    'Формат ключей анимации UE4 не поддерживается или данные повреждены',
    'UE4 animation keys are malformed or use an unsupported format',
  ],
  'unreal-editor-animation-retargeting': [
    'Аддитивные клипы и клипы с собственной позой ретаргетинга пока не поддерживаются',
    'Additive clips and clips with their own retarget pose are unsupported',
  ],
  'unreal-editor-animation-skeleton-missing': [
    'Исходный скелет клипа не найден',
    'The source skeleton for the clip was not found',
  ],
  'unreal-editor-animation-skeleton-mismatch': [
    'Ожидаемый скелет или ключи клипа не совпадают с исходным ригом',
    'The expected skeleton or clip keys do not match the source rig',
  ],
  'unreal-editor-animation-limit': [
    'Достигнут лимит ключей или клипов анимации UE4',
    'UE4 animation key or clip limit reached',
  ],
  'unreal-editor-animation-bone-tracks-only': [
    'Экспортированы ключи костей. События и пользовательские кривые остались в исходнике',
    'Bone keys were exported. Events and custom curves remain in the source.',
  ],
  'unreal-source-mesh-invalid-model': [
    'Геометрия исходного меша UE4 не прошла проверку',
    'UE4 source mesh geometry failed validation',
  ],
  'unreal-source-mesh-lods-need-build': [
    'В пакете отсутствует геометрия некоторых LOD',
    'The package lacks geometry for some LODs',
  ],
  'unreal-source-mesh-material-graphs-not-extracted': [
    'Из исходного меша получены слоты и ссылки на материалы',
    'Material slots and references were extracted from the source mesh',
  ],
  'unreal-source-mesh-editor-build-not-applied': [
    'Восстановлена исходная геометрия UE4. Сборка меша редактором не выполнялась.',
    'UE4 source geometry was recovered. Editor mesh build settings were not applied.',
  ],
  'unreal-source-collision-layout': [
    'Данные коллизии UE4 имеют неподдерживаемую структуру',
    'Unsupported UE4 collision data layout',
  ],
  'unreal-source-collision-partial': [
    'Некоторые формы коллизии не удалось восстановить',
    'Some collision shapes could not be recovered',
  ],
  'unreal-source-collision-preview': [
    'GLB коллизии не прошёл проверку',
    'The collision GLB failed validation',
  ],
  'unreal-cooked-collision-layout': [
    'Структура BodySetup в cooked-пакете не поддерживается',
    'Unsupported cooked BodySetup layout',
  ],
  'unreal-cooked-collision-complex': [
    'Треугольная коллизия PhysX повреждена, превышает лимит или имеет неподдерживаемый формат',
    'The PhysX triangle collision is damaged, oversized or uses an unsupported layout',
  ],
  'unreal-cooked-collision-export-missing': [
    'Для коллизии нужен связанный файл .uexp',
    'Collision data requires the .uexp companion',
  ],
  'unreal-cooked-collision-read': [
    'Не удалось прочитать коллизию',
    'Could not read collision data',
  ],
  'unreal-cooked-collision-size': [
    'Данные коллизии превышают допустимый размер',
    'Collision data exceeds the allowed size',
  ],
  'unreal-cooked-collision-partial': [
    'Некоторые формы коллизии не удалось восстановить',
    'Some collision shapes could not be recovered',
  ],
  'unreal-cooked-collision-preview': [
    'GLB коллизии не прошёл проверку',
    'The collision GLB failed validation',
  ],
  'unreal-cooked-collision-budget': [
    'Достигнут лимит обработки коллизий',
    'Collision processing limit reached',
  ],
  'unreal-ue4-skeleton-layout': [
    'Формат скелета повреждён или пока не поддерживается',
    'The skeleton format is malformed or unsupported',
  ],
  'unreal-ue4-skeleton-export-missing': [
    'Отсутствует файл .uexp со скелетом или позой меша',
    'The .uexp file for the skeleton or mesh pose is missing',
  ],
  'unreal-ue4-skeleton-read': [
    'Не удалось прочитать данные скелета',
    'Could not read the skeleton data',
  ],
  'unreal-skeleton-count-limit': [
    'Достигнут лимит количества скелетов',
    'Skeleton count limit reached',
  ],
  'unreal-skeleton-size-limit': [
    'Достигнут лимит объёма данных скелетов',
    'Skeleton data size limit reached',
  ],
  'unreal-skeleton-metadata-only': [
    'Сохранены кости и трансформации в исходной позе',
    'Bones and transforms were retained in the reference pose',
  ],
  'unreal-source-material-time-budget': [
    'Достигнут лимит времени чтения материалов UE4',
    'UE4 material read time limit reached',
  ],
  'unreal-sound-cue-time-budget': [
    'Достигнут лимит времени чтения SoundCue',
    'SoundCue read time limit reached',
  ],
  'unreal-sound-cue-layout': [
    'Структура графа SoundCue повреждена или не поддерживается',
    'The SoundCue graph layout is malformed or unsupported',
  ],
  'unreal-sound-cue-unsupported-node': [
    'Часть узлов SoundCue сохранена без настроек',
    'Some SoundCue nodes were retained without settings',
  ],
  'unreal-sound-cue-no-root': [
    'В SoundCue отсутствует выходной узел',
    'SoundCue has no output node',
  ],
  'unreal-sound-cue-external-settings': [
    'Внешние настройки звука и затухания требуют Unreal',
    'External sound and attenuation settings require Unreal',
  ],
  'unreal-sound-cue-wave-reference': [
    'Ссылка SoundCue на SoundWave не подтверждена',
    'The SoundCue reference to SoundWave could not be verified',
  ],
  'unreal-sound-cue-wave-missing': [
    'Связанный SoundWave отсутствует в выбранной папке',
    'The referenced SoundWave is missing from the selected folder',
  ],
  'unreal-sound-cue-wave-unavailable': [
    'Связанный SoundWave найден, но WAV недоступен',
    'The referenced SoundWave was found but its WAV is unavailable',
  ],
  'unreal-sound-cue-no-waves': [
    'В графе SoundCue нет доступных ссылок на звук',
    'The SoundCue graph has no available sound references',
  ],
  'unreal-viewer-no-versioned-ue4-inputs': [
    'Нет пакетов с поддерживаемой версией UE4',
    'No supported versioned UE4 packages were found',
  ],
  'unreal-viewer-space-limit': [
    'Недостаточно места для декодирования UE4',
    'Insufficient space for UE4 decoding',
  ],
  'unreal-viewer-failed': [
    'UE Viewer завершился с ошибкой',
    'UE Viewer failed',
  ],
  'unreal-viewer-timeout': [
    'Истекло время декодирования UE4',
    'UE4 decoding timed out',
  ],
  'unreal-viewer-invalid-model': [
    'Модель UE Viewer не прошла проверку',
    'The UE Viewer model failed validation',
  ],
  'unreal-viewer-invalid-animation': [
    'Анимация UE Viewer не прошла проверку',
    'The UE Viewer animation failed validation',
  ],
  'actorx-animation-requires-compatible-skeleton': [
    'Для использования PSA нужен совместимый скелет',
    'PSA requires a compatible skeleton',
  ],
  'actorx-sampled-bone-tracks-only': [
    'Восстановлены ключи костей из PSA',
    'Bone keys were recovered from PSA',
  ],
  'unreal-actorx-no-compatible-skeleton': [
    'В пакете не найден скелет с подходящей позой привязки',
    'The package contains no skeleton with a compatible bind pose',
  ],
  'unreal-actorx-ambiguous-skeleton': [
    'Клип подходит нескольким моделям с одинаковой позой привязки',
    'The clip matches multiple models with the same bind pose',
  ],
  'unreal-actorx-unsupported-tracks': [
    'Ключи или настройки PSA нельзя безопасно привязать к скелету',
    'PSA keys or settings could not be safely bound to a skeleton',
  ],
  'unreal-actorx-duplicate-clip': [
    'Имя клипа уже используется в этой модели',
    'This model already uses the clip name',
  ],
  'unreal-actorx-animation-limit': [
    'Достигнут лимит ключей или клипов анимации',
    'Animation key or clip limit reached',
  ],
  'unreal-animation-model-size-limit': [
    'Модель с анимациями превышает лимит glTF',
    'The animated model exceeds the glTF size limit',
  ],
  'unreal-animated-derivative-fallback': [
    'Анимации сохранились в glTF. Blender экспортировал вариант без добавленных клипов.',
    'Animations remain in glTF. Blender exported a derivative without the added clips.',
  ],
  'unreal-viewer-original-gltf-has-no-material-maps': [
    'Исходный glTF содержит только геометрию и данные меша',
    'The original glTF contains geometry and mesh data only',
  ],
  'unreal-viewer-texture-exported-from-decoded-mip': [
    'PNG восстановлен из доступного мип-уровня Unreal',
    'PNG was recovered from an available Unreal mip',
  ],
  'unreal-material-preview-approximate': [
    'Текстуры восстановлены по параметрам. Отображение может отличаться от Unreal.',
    'Textures were recovered from material parameters. Rendering may differ from Unreal.',
  ],
  'unreal-material-model-size-limit': [
    'Модель с описанием материалов превышает лимит glTF',
    'The material-enriched model exceeds the glTF size limit',
  ],
  'unreal-material-conversion-fallback': [
    'Blender конвертировал модель без восстановленных текстур',
    'Blender converted the model without the recovered textures',
  ],
  'unreal-packed-material-ambiguous': [
    'Указано несколько карт или схем упаковки каналов',
    'Several packed maps or layouts were specified',
  ],
  'unreal-packed-material-unconfirmed': [
    'Карта каналов не подтверждена параметрами Unreal',
    'Unreal parameters did not identify a verified packed map',
  ],
  'unreal-packed-material-missing': [
    'Карта каналов не найдена',
    'Packed map missing',
  ],
  'unreal-packed-material-image-unsupported': [
    'Формат PNG карты каналов не поддерживается',
    'Unsupported PNG format for the packed map',
  ],
  'shader-graph-not-reconstructed': [
    'Граф шейдера не восстановлен',
    'The shader graph was not reconstructed',
  ],
  'texture-color-space-from-parameter-role': [
    'Цветовое пространство определено по роли параметра',
    'Color space was inferred from the parameter role',
  ],
  'normal-orientation-and-packed-channels-unverified': [
    'Ориентация нормалей и упаковка каналов требуют проверки',
    'Normal orientation and channel packing require review',
  ],
  'normal-orientation-unverified': [
    'Ориентация карты нормалей требует проверки',
    'Normal map orientation requires review',
  ],
  'unreal-opacity-mask-neutral-color': [
    'Маска прозрачности восстановлена с нейтральным цветом',
    'The opacity mask was recovered with a neutral color',
  ],
  'unreal-opacity-mask-unresolved': [
    'Вход маски прозрачности не удалось связать с текстурой',
    'The opacity mask input could not be linked to a texture',
  ],
  'unreal-packed-shader-operations-unverified': [
    'Операции шейдера над каналами карты не восстановлены',
    'Shader operations on packed channels were not recovered',
  ],
  'unreal-version-unavailable': [
    'Запрошенная версия Unreal недоступна',
    'Requested Unreal version unavailable',
  ],
  'unreal-editor-version-unsupported': [
    'Версия Unreal Editor не поддерживается',
    'Unsupported Unreal Editor version',
  ],
  'unreal-companion-orphan': [
    'Отсутствует связанный пакет Unreal',
    'Related Unreal package missing',
  ],
  'unreal-package-companion-ambiguous': [
    'Несколько исходных пакетов для одних файлов данных',
    'Multiple source packages use the same companion files',
  ],
  'unreal-use-container-import': [
    'Контейнер можно проанализировать отдельно',
    'Inspect the container separately',
  ],
}
