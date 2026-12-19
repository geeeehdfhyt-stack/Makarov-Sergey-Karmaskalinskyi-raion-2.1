const loadingElement = document.getElementById('loading');
const infoElement = document.getElementById('info');

// Проверка наличия OpenLayers
if (!ol || !ol.source?.GeoTIFF) {
  console.error("Ошибка: OpenLayers или GeoTIFF источник не загружен!");
  loadingElement.innerHTML = "Ошибка: Не удалось загрузить OpenLayers или GeoTIFF источник";
  throw new Error("OpenLayers или GeoTIFF источник не загружен");
}

console.log("OpenLayers загружен, GeoTIFF источник доступен");

// Базовая карта (OSM)
const map = new ol.Map({
  target: 'map',
  layers: [
    new ol.layer.Tile({
      source: new ol.source.OSM(),
    }),
  ],
  view: new ol.View({
    center: ol.proj.fromLonLat([56.0, 54.74]),
    zoom: 7,
  }),
});

// Переменные для хранения слоев
let currentLayer = null;
let geoTiffLayer1 = null;
let geojsonLayer = null;
let geoTiffLayer2 = null;
let geoTiffLayer4 = null;
let geoTiffLayer5 = null;

// Новые переменные для векторных слоев
let pointsLayer = null;
let linesLayer = null;
let polygonsLayer = null;

// Информационная панель
function updateInfo(text) {
  infoElement.innerHTML = '<h4>GeoTIFF Viewer</h4>' + (text || '...');
}

// Функция для активации кнопки
function setActiveButton(buttonId) {
  document.querySelectorAll('.layer-controls button').forEach(btn => {
    btn.classList.remove('active');
  });
  
  const activeBtn = document.getElementById(buttonId);
  if (activeBtn) {
    activeBtn.classList.add('active');
  }
}

// Функция для переключения состояния векторных кнопок
function toggleVectorButton(buttonId, isActive) {
  const button = document.getElementById(buttonId);
  if (button) {
    if (isActive) {
      button.classList.add('active');
    } else {
      button.classList.remove('active');
    }
  }
}

// Функция удаления текущего слоя
function removeCurrentLayer() {
  if (currentLayer) {
    map.removeLayer(currentLayer);
    currentLayer = null;
  }
}

// Функция удаления всех векторных слоев
function removeAllVectorLayers() {
  if (pointsLayer) {
    map.removeLayer(pointsLayer);
    pointsLayer = null;
    toggleVectorButton('togglePoints', false);
  }
  
  if (linesLayer) {
    map.removeLayer(linesLayer);
    linesLayer = null;
    toggleVectorButton('toggleLines', false);
  }
  
  if (polygonsLayer) {
    map.removeLayer(polygonsLayer);
    polygonsLayer = null;
    toggleVectorButton('togglePolygons', false);
  }
  
  console.log("Все векторные слои удалены");
  updateInfo("Векторные слои очищены");
}

// Улучшенная функция подгонки карты под границы источника
function fitToGeoTIFF(geoTiffSource, layerName = '') {
  return new Promise((resolve) => {
    const tryFit = () => {
      if (geoTiffSource.getState() === 'ready') {
        const viewConfig = geoTiffSource.getView();
        let extent = null;

        // Пробуем разные способы получить extent
        if (viewConfig?.extent) {
          extent = viewConfig.extent;
          console.log(`[${layerName}] extent из getView():`, extent);
        } else if (geoTiffSource.getTileGrid) {
          extent = geoTiffSource.getTileGrid().getExtent();
          console.log(`[${layerName}] extent из getTileGrid():`, extent);
        }

        if (extent && !extent.some(coord => !isFinite(coord))) {
          map.getView().fit(extent, {
            padding: [50, 50, 50, 50],
            maxZoom: 18, // Увеличим максимальный zoom для лучшего приближения
            duration: 1500,
          });
          console.log(`[${layerName}] Карта подогнана под GeoTIFF:`, extent);
          resolve(true);
        } else {
          console.warn(`[${layerName}] Границы не найдены или невалидны, пробуем снова...`);
          setTimeout(tryFit, 500);
        }
      } else if (geoTiffSource.getState() === 'error') {
        console.error(`[${layerName}] Ошибка загрузки источника`);
        resolve(false);
      } else {
        // Если источник еще не готов, ждем и пробуем снова
        setTimeout(tryFit, 500);
      }
    };

    // Запускаем первую попытку
    tryFit();
  });
}

// Загрузка первого GeoTIFF (my1_rgb_fixed.tif)
async function loadLayer1() {
  try {
    removeCurrentLayer();
    
    if (!geoTiffLayer1) {
      const tiffUrl = "my1_rgb_fixed.tif";
      console.log("Загружаю GeoTIFF:", tiffUrl);
      updateInfo("Загрузка GeoTIFF...");
      loadingElement.textContent = "Загрузка GeoTIFF...";

      const response = await fetch(tiffUrl);
      if (!response.ok) throw new Error(`Файл не найден: ${response.status} ${response.statusText}`);

      const geoTiffSource = new ol.source.GeoTIFF({
        sources: [{ url: tiffUrl, bands: [1, 2, 3] }],
        normalize: true,
      });

      geoTiffLayer1 = new ol.layer.WebGLTile({
        source: geoTiffSource,
        opacity: 0.9,
      });

      // Немедленно пытаемся приблизиться при первой загрузке
      await fitToGeoTIFF(geoTiffSource, 'my1_rgb_fixed');
    }

    map.addLayer(geoTiffLayer1);
    currentLayer = geoTiffLayer1;
    console.log("GeoTIFF слой добавлен!");

    // Всегда подгоняем карту при переключении на слой
    if (geoTiffLayer1.getSource().getState() === 'ready') {
      fitToGeoTIFF(geoTiffLayer1.getSource(), 'my1_rgb_fixed');
    }

    setActiveButton('layer1');
    updateInfo("Файл: my1_rgb_fixed.tif");
    loadingElement.style.display = "none";
    
  } catch (err) {
    console.error("Ошибка загрузки слоя 1:", err);
    updateInfo("Ошибка загрузки my1_rgb_fixed.tif!");
    loadingElement.innerHTML = "Ошибка: " + err.message;
  }
}


// ===== НОВОЕ: функция раскраски по классу =====
// ===== СТИЛЬ ДЛЯ 3.geojson (по атрибуту Class) =====
function geojsonStyleByClass(feature) {
  const cls = feature.get('Class'); // <-- поле из GeoJSON

  let fillColor = 'rgba(218,203,160, 1)'; // цвет по умолчанию

  if (cls === 'A') fillColor = 'rgba(218, 203, 160, 1)';
  else if (cls === 'B') fillColor = 'rgba(255, 243, 138, 1)';
  else if (cls === 'C') fillColor = 'rgba(245, 184, 90, 1)';
  else if (cls === 'D') fillColor = 'rgba(255, 243, 138, 1)';
  else if (cls === 'E') fillColor = 'rgba(245, 184, 90, 1)';
  else if (cls === 'F') fillColor = 'rgba(218, 203, 160, 1)';
  else if (cls === 'G') fillColor = 'rgba(255, 243, 138, 1)';
  else if (cls === 'H') fillColor = 'rgba(248, 210, 148, 1)';
  else if (cls === 'I') fillColor = 'rgba(218, 203, 160, 1)';
  else if (cls === 'J') fillColor = 'rgba(248, 210, 148, 1)';
  else if (cls === 'K') fillColor = 'rgba(255, 243, 138, 1)';
  else if (cls === 'L') fillColor = 'rgba(248, 210, 148, 1)';

  return new ol.style.Style({
    stroke: new ol.style.Stroke({
      color: '#333',
      width: 2
    }),
    fill: new ol.style.Fill({
      color: fillColor
    })
  });
}
// ===== КОНЕЦ НОВОГО =====

// ===== НОВОЕ: стиль с подписью =====
// Стиль с подписью: текст берётся из поля name каждого объекта
function labelStyles(feature) {
  return new ol.style.Style({
    stroke: new ol.style.Stroke({ color: '#0d47a1', width: 2 }),
    fill: new ol.style.Fill({ color: 'rgba(33, 150, 243, 0.25)' }),
    text: new ol.style.Text({
      text: feature.get('landuse'),  
      font: 'bold 14px Arial',
      fill: new ol.style.Fill({ color: '#0d47a1' }),
      stroke: new ol.style.Stroke({ color: 'white', width: 4 }),     // белая обводка букв
      overflow: true,
    }),
  });
}
// ===== КОНЕЦ НОВОГО =====

// Загрузка GeoJSON (2.geojson)
async function loadLayer2() {
  try {
    removeCurrentLayer();
    
    if (!geojsonLayer) {
       // ===== ИЗМЕНЕНО: загружаем 2.geojson =====
      const geojsonUrl = "3.geojson";
      // ===== КОНЕЦ ИЗМЕНЕНИЯ =====
      console.log("Загружаю GeoJSON:", geojsonUrl);
      updateInfo("Загрузка GeoJSON...");

      const response = await fetch(geojsonUrl);
      if (!response.ok) {
        throw new Error(`Файл не найден: ${response.status} ${response.statusText}`);
      }

  const geojsonSource = new ol.source.Vector({
        url: geojsonUrl,
        format: new ol.format.GeoJSON()
      });

        // ===== ИЗМЕНЕНО: стиль берётся из функции, стиль с подписью =====
      geojsonLayer = new ol.layer.Vector({
        source: geojsonSource,
        style: geojsonStyleByClass // функция вызывается для КАЖДОГО объекта
      });
      // ===== КОНЕЦ ИЗМЕНЕНИЯ =====

      geojsonSource.on('change', function() {
        if (geojsonSource.getState() === 'ready') {
          const extent = geojsonSource.getExtent();
          if (extent && extent[0] !== Infinity) {
            map.getView().fit(extent, {
              padding: [50, 50, 50, 50],
              maxZoom: 15,
              duration: 1000,
            });
          }
        }
      });
    }

    map.addLayer(geojsonLayer);
    currentLayer = geojsonLayer;

    // Всегда подгоняем карту при переключении на GeoJSON слой
    if (geojsonLayer.getSource().getState() === 'ready') {
      const extent = geojsonLayer.getSource().getExtent();
      if (extent && extent[0] !== Infinity) {
        map.getView().fit(extent, {
          padding: [50, 50, 50, 50],
          maxZoom: 15,
          duration: 1000,
        });
      }
    }

    setActiveButton('layer2');
    updateInfo("Активный слой: 3.geojson");
    
  } catch (err) {
    console.error("Ошибка загрузки слоя 2:", err);
    updateInfo("Ошибка загрузки 3.geojson: " + err.message);
  }
}

// Загрузка второго GeoTIFF (Landsat.tif)
async function loadLayer3() {
  try {
    removeCurrentLayer();
    
    if (!geoTiffLayer2) {
      const tiffUrl = "Landsat.tif";
      console.log("Загружаю GeoTIFF:", tiffUrl);
      updateInfo("Загрузка Landsat.tif...");

      const response = await fetch(tiffUrl);
      if (!response.ok) {
        throw new Error(`Файл не найден: ${response.status} ${response.statusText}`);
      }

      const geoTiffSource = new ol.source.GeoTIFF({
        sources: [
          {
            url: tiffUrl,
            bands: [1, 2, 3],
          },
        ],
        normalize: true,
      });

      geoTiffLayer2 = new ol.layer.WebGLTile({
        source: geoTiffSource,
        opacity: 0.9,
      });

      // Подгоняем при первой загрузке
      await fitToGeoTIFF(geoTiffSource, 'Landsat');
    }

    map.addLayer(geoTiffLayer2);
    currentLayer = geoTiffLayer2;
    console.log("Landsat GeoTIFF слой добавлен!");

    // Всегда подгоняем карту при переключении на слой
    if (geoTiffLayer2.getSource().getState() === 'ready') {
      fitToGeoTIFF(geoTiffLayer2.getSource(), 'Landsat');
    }

    setActiveButton('layer3');
    updateInfo("Активный слой: Landsat.tif");
    
  } catch (err) {
    console.error("Ошибка загрузки слоя 3:", err);
    updateInfo("Ошибка загрузки Landsat.tif: " + err.message);
    
    if (err.message.includes('404')) {
      console.log("Файл Landsat.tif не найден. Используйте только кнопки 1 и 2.");
    }
  }
}

// Загрузка третьего GeoTIFF (Sentinal.tif)
async function loadLayer4() {
  try {
    removeCurrentLayer();
    
    if (!geoTiffLayer4) {
      const tiffUrl = "Sentinal.tif";
      console.log("Загружаю GeoTIFF:", tiffUrl);
      updateInfo("Загрузка Sentinal.tif...");

      const response = await fetch(tiffUrl);
      if (!response.ok) {
        throw new Error(`Файл не найден: ${response.status} ${response.statusText}`);
      }

      const geoTiffSource = new ol.source.GeoTIFF({
        sources: [
          {
            url: tiffUrl,
            bands: [1, 2, 3],
          },
        ],
        normalize: true,
      });

      geoTiffLayer4 = new ol.layer.WebGLTile({
        source: geoTiffSource,
        opacity: 0.9,
      });

      // Подгоняем при первой загрузке
      await fitToGeoTIFF(geoTiffSource, 'Sentinal');
    }

    map.addLayer(geoTiffLayer4);
    currentLayer = geoTiffLayer4;
    console.log("Sentinal.tif GeoTIFF слой добавлен!");

    // Всегда подгоняем карту при переключении на слой
    if (geoTiffLayer4.getSource().getState() === 'ready') {
      fitToGeoTIFF(geoTiffLayer4.getSource(), 'Sentinal');
    }

    setActiveButton('layer4');
    updateInfo("Активный слой: Sentinal.tif");
    
  } catch (err) {
    console.error("Ошибка загрузки слоя 4:", err);
    updateInfo("Ошибка загрузки Sentinal.tif: " + err.message);
    
    if (err.message.includes('404')) {
      console.log("Файл Sentinal.tif не найден. Используйте только кнопки 1 и 2.");
    }
  }
}

// Загрузка пятого GeoTIFF (Umbra3.tif)
async function loadLayer5() {
  try {
    removeCurrentLayer();
    
    if (!geoTiffLayer5) {
      const tiffUrl = "Umbra3.tif";
      console.log("Загружаю GeoTIFF:", tiffUrl);
      updateInfo("Загрузка Umbra3.tif...");

      const response = await fetch(tiffUrl);
      if (!response.ok) {
        throw new Error(`Файл не найден: ${response.status} ${response.statusText}`);
      }

      const geoTiffSource = new ol.source.GeoTIFF({
        sources: [
          {
            url: tiffUrl,
            bands: [1, 2, 3],
            min: 0,
            max: 255
          },
        ],
        normalize: true,
        wrapX: false,
      });

      geoTiffLayer5 = new ol.layer.WebGLTile({
        source: geoTiffSource,
        opacity: 1.0,
      });

      // Подгоняем при первой загрузке
      await fitToGeoTIFF(geoTiffSource, 'Umbra3');
    }

    map.addLayer(geoTiffLayer5);
    currentLayer = geoTiffLayer5;
    console.log("Umbra3.tif GeoTIFF слой добавлен!");

    // Всегда подгоняем карту при переключении на слой
    if (geoTiffLayer5.getSource().getState() === 'ready') {
      fitToGeoTIFF(geoTiffLayer5.getSource(), 'Umbra3');
    }

    setActiveButton('layer5');
    updateInfo("Активный слой: Umbra3.tif");
    
  } catch (err) {
    console.error("Ошибка загрузки слоя 5:", err);
    updateInfo("Ошибка загрузки Umbra3.tif: " + err.message);
  }
}
// Функции для векторных слоев
async function togglePoints() {
  try {
    if (pointsLayer) {
      map.removeLayer(pointsLayer);
      pointsLayer = null;
      toggleVectorButton('togglePoints', false);
      console.log("Слой точек удален");
      return;
    }

    const geojsonUrl = "points.geojson";
    console.log("Загружаю точки:", geojsonUrl);

    const response = await fetch(geojsonUrl);
    if (!response.ok) throw new Error(`Файл не найден: ${response.status}`);

    const vectorSource = new ol.source.Vector({
      url: geojsonUrl,
      format: new ol.format.GeoJSON()
    });

    pointsLayer = new ol.layer.Vector({ 
      source: vectorSource,
    // ===== ИЗМЕНЕНО: точки-звёздочки =====
      style: new ol.style.Style({
        image: new ol.style.RegularShape({
          points: 5,        // 5 лучей
          radius: 12,       // внешний радиус
          radius2: 5,       // внутренний радиус -> получается звезда
          fill: new ol.style.Fill({ color: 'gold' }),
          stroke: new ol.style.Stroke({ color: '#333', width: 1.5 })
        })
      })
      // ===== КОНЕЦ ИЗМЕНЕНИЯ =====
  })

    map.addLayer(pointsLayer);
    toggleVectorButton('togglePoints', true);
    console.log("Слой точек добавлен");

  } catch (err) {
    console.error("Ошибка загрузки точек:", err);
    updateInfo("Ошибка загрузки точек: " + err.message);
  }
}

async function toggleLines() {
  try {
    if (linesLayer) {
      map.removeLayer(linesLayer);
      linesLayer = null;
      toggleVectorButton('toggleLines', false);
      console.log("Слой линий удален");
      return;
    }

    const geojsonUrl = "lines.geojson";
    console.log("Загружаю линии:", geojsonUrl);

    const response = await fetch(geojsonUrl);
    if (!response.ok) throw new Error(`Файл не найден: ${response.status}`);

    const vectorSource = new ol.source.Vector({
      url: geojsonUrl,
      format: new ol.format.GeoJSON()
    });

    linesLayer = new ol.layer.Vector({
      source: vectorSource,
       // ===== ИЗМЕНЕНО: пунктирные линии =====
      style: new ol.style.Style({
        stroke: new ol.style.Stroke({
          color: '#d50000',
          width: 3,
          lineDash: [12, 8]   // 12 px штрих, 8 px пробел
        })
      })
      // ===== КОНЕЦ ИЗМЕНЕНИЯ =====
    })

    map.addLayer(linesLayer);
    toggleVectorButton('toggleLines', true);
    console.log("Слой линий добавлен");

  } catch (err) {
    console.error("Ошибка загрузки линий:", err);
    updateInfo("Ошибка загрузки линий: " + err.message);
  }
}

async function togglePolygons() {
  try {
    if (polygonsLayer) {
      map.removeLayer(polygonsLayer);
      polygonsLayer = null;
      toggleVectorButton('togglePolygons', false);
      console.log("Слой полигонов удален");
      return;
    }

    const geojsonUrl = "polygons.geojson";
    console.log("Загружаю полигоны:", geojsonUrl);

    const response = await fetch(geojsonUrl);
    if (!response.ok) throw new Error(`Файл не найден: ${response.status}`);

    const vectorSource = new ol.source.Vector({
      url: geojsonUrl,
      format: new ol.format.GeoJSON()
    });

    polygonsLayer = new ol.layer.Vector({
      source: vectorSource,
        // ===== ИЗМЕНЕНО: полигоны с точечной границей =====
      style: new ol.style.Style({
        stroke: new ol.style.Stroke({
          color: '#1b5e20',
          width: 3,
          lineDash: [2, 6],   // точки
          lineCap: 'round'
        }),
        fill: new ol.style.Fill({
          color: 'rgba(129, 199, 132, 0.4)'
        })
      })
      // ===== КОНЕЦ ИЗМЕНЕНИЯ =====
    });

    map.addLayer(polygonsLayer);
    toggleVectorButton('togglePolygons', true);
    console.log("Слой полигонов добавлен");

  } catch (err) {
    console.error("Ошибка загрузки полигонов:", err);
    updateInfo("Ошибка загрузки полигонов: " + err.message);
  }
}

// Инициализация карты
(async function () {
  try {
    console.log("Инициализация карты...");
    
    // Загружаем первый слой по умолчанию
    await loadLayer1();
    
    // Добавляем обработчики для кнопок
    document.getElementById('layer1').addEventListener('click', loadLayer1);
    document.getElementById('layer2').addEventListener('click', loadLayer2);
    document.getElementById('layer3').addEventListener('click', loadLayer3);
    document.getElementById('layer4').addEventListener('click', loadLayer4);
    document.getElementById('layer5').addEventListener('click', loadLayer5);
    
    // Добавляем обработчики для векторных кнопок
    document.getElementById('togglePoints').addEventListener('click', togglePoints);
    document.getElementById('toggleLines').addEventListener('click', toggleLines);
    document.getElementById('togglePolygons').addEventListener('click', togglePolygons);
    document.getElementById('clearVectors').addEventListener('click', removeAllVectorLayers);

    console.log("Карта инициализирована успешно");
    
  } catch (err) {
    console.error("Ошибка инициализации:", err);
    updateInfo("Ошибка инициализации!");
    loadingElement.innerHTML = "Ошибка: " + err.message;
  }
})();

// ===== НОВОЕ: фильтры и сетка координат =====
let brightOn = false;
let contrastOn = false;
let graticuleLayer = null;

// Применяем CSS-фильтры ко всем слоям карты (блок .ol-layers внутри #map)
function applyMapFilter() {
  const parts = [];
  if (brightOn) parts.push('brightness(1.4)');
  if (contrastOn) parts.push('contrast(1.6)');
  document.querySelector('#map .ol-layers').style.filter = parts.join(' ');
}

document.getElementById('filter1').addEventListener('click', (e) => {
  brightOn = !brightOn;                         // переключаем вкл/выкл
  e.target.classList.toggle('on', brightOn);    // подсветка кнопки
  applyMapFilter();
});

document.getElementById('filter2').addEventListener('click', (e) => {
  contrastOn = !contrastOn;
  e.target.classList.toggle('on', contrastOn);
  applyMapFilter();
});

// Сетка широт и долгот с подписями
document.getElementById('toggleGrid').addEventListener('click', (e) => {
  if (graticuleLayer) {
    map.removeLayer(graticuleLayer);
    graticuleLayer = null;
  } else {
    graticuleLayer = new ol.layer.Graticule({
      strokeStyle: new ol.style.Stroke({ color: 'rgba(0, 0, 0, 0.6)', width: 1, lineDash: [4, 4] }),
      showLabels: true,
      wrapX: false,
    });
    map.addLayer(graticuleLayer);
  }
  e.target.classList.toggle('on', !!graticuleLayer);
});
// ===== КОНЕЦ НОВОГО =====

// ===== НОВОЕ: новые слои: спутник, рельеф, тепловая карта =====
let satelliteLayer = null;
let topoLayer = null;
let heatLayer = null;

// Общая функция: показать слой вместо текущего и подсветить кнопку
function showLayer(layer, buttonId, name) {
  removeCurrentLayer();
  map.addLayer(layer);
  currentLayer = layer;
  setActiveButton(buttonId);
  updateInfo('Активный слой: ' + name);
}

// Спутниковые снимки Esri World Imagery
function loadLayer6() {
  if (!satelliteLayer) {
    satelliteLayer = new ol.layer.Tile({
      source: new ol.source.XYZ({
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        attributions: 'Tiles © Esri',
        maxZoom: 19,
      }),
    });
  }
  showLayer(satelliteLayer, 'layer6', 'Спутник (Esri)');
}

// Топографическая карта с горизонталями (OpenTopoMap)
function loadLayer7() {
  if (!topoLayer) {
    topoLayer = new ol.layer.Tile({
      source: new ol.source.XYZ({
        url: 'https://{a-c}.tile.opentopomap.org/{z}/{x}/{y}.png',
        attributions: '© OpenTopoMap (CC-BY-SA)',
        maxZoom: 17,
      }),
    });
  }
  showLayer(topoLayer, 'layer7', 'Высотная карта (OpenTopoMap)');
}

// Тепловая карта по точкам из points.geojson
function loadLayer8() {
  if (!heatLayer) {
    const heatSource = new ol.source.Vector({
      url: 'points.geojson',
      format: new ol.format.GeoJSON(),
    });
    heatLayer = new ol.layer.Heatmap({
      source: heatSource,
      blur: 30,     // размытие пятен
      radius: 20,   // радиус пятна
    });
    // когда точки загрузятся — приблизиться к ним
    heatSource.once('featuresloadend', () => {
      map.getView().fit(heatSource.getExtent(), { padding: [80, 80, 80, 80], maxZoom: 16, duration: 1000 });
    });
  }
  showLayer(heatLayer, 'layer8', 'Тепловая карта (points.geojson)');
}

document.getElementById('layer6').addEventListener('click', loadLayer6);
document.getElementById('layer7').addEventListener('click', loadLayer7);
document.getElementById('layer8').addEventListener('click', loadLayer8);
// ===== КОНЕЦ НОВОГО =====

// ===== НОВОЕ: всплывающее окно при щелчке по объекту =====
const popupElement = document.getElementById('popup');

// Overlay — HTML-элемент, «прикреплённый» к точке на карте
const popup = new ol.Overlay({
  element: popupElement,
  positioning: 'bottom-center',
  offset: [0, -12],
});
map.addOverlay(popup);

map.on('singleclick', (evt) => {
  // ищем векторный объект под курсором
  const feature = map.forEachFeatureAtPixel(evt.pixel, f => f, {
    layerFilter: layer => layer instanceof ol.layer.Vector,
  });

  if (!feature) {
    popup.setPosition(undefined);   // щёлкнули мимо — прячем окно
    return;
  }

  // собираем все поля объекта, кроме геометрии
  const props = feature.getProperties();
  let html = '<b>Объект</b><br>';
  for (const key in props) {
    if (key === 'geometry') continue;
    html += key + ': ' + props[key] + '<br>';
  }
  popupElement.innerHTML = html;
  popup.setPosition(evt.coordinate);
});

// курсор-«рука» над объектами
map.on('pointermove', (evt) => {
  map.getTargetElement().style.cursor = map.hasFeatureAtPixel(evt.pixel) ? 'pointer' : '';
});
// ===== КОНЕЦ НОВОГО =====

// ===== НОВОЕ: кнопки-ссылки =====
// Открыть статью Википедии в новой вкладке ('_blank')
document.getElementById('openWiki').addEventListener('click', () => {
  window.open(
    'https://ru.wikipedia.org/wiki/%D0%9A%D0%B0%D1%80%D0%BC%D0%B0%D1%81%D0%BA%D0%B0%D0%BB%D0%B8%D0%BD%D1%81%D0%BA%D0%B8%D0%B9_%D1%80%D0%B0%D0%B9%D0%BE%D0%BD?ysclid=mxuneq5f7c928444724',
    '_blank'
  );
});

// Перейти на страницу info.html в этой же вкладке
document.getElementById('openInfo').addEventListener('click', () => {
  window.location.href = 'info.html';
});
// ===== КОНЕЦ НОВОГО =====

// ===== НОВОЕ: прозрачность текущего слоя =====
const opacitySlider = document.getElementById('opacitySlider');
const opacityValue = document.getElementById('opacityValue');

// Движение ползунка меняет прозрачность текущего слоя
opacitySlider.addEventListener('input', () => {
  opacityValue.textContent = opacitySlider.value;
  if (currentLayer) {
    currentLayer.setOpacity(opacitySlider.value / 100);  // 0..100 -> 0..1
  }
});

// Новый растровый слой сразу получает значение ползунка
map.getLayers().on('add', (e) => {
  if (!(e.element instanceof ol.layer.Vector)) {
    e.element.setOpacity(opacitySlider.value / 100);
  }
});
// ===== КОНЕЦ НОВОГО =====

// ===== НОВОЕ: цвет полигонов из палитры =====
// '#ff8800' + 0.3  ->  'rgba(255, 136, 0, 0.3)'
function hexToRgba(hex, alpha) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Собираем стиль из значений полей
function makePolygonStyle() {
  const fill = document.getElementById('fillColor').value;
  const stroke = document.getElementById('strokeColor').value;
  const opacity = document.getElementById('fillOpacity').value / 100;
  const width = Number(document.getElementById('strokeWidth').value);

  return new ol.style.Style({
    stroke: new ol.style.Stroke({ color: stroke, width: width }),
    fill: new ol.style.Fill({ color: hexToRgba(fill, opacity) }),
  });
}


// Любое изменение поля — перекрашиваем
['fillColor', 'strokeColor', 'fillOpacity', 'strokeWidth'].forEach(id => {
  document.getElementById(id).addEventListener('input', repaintPolygons);
});

// Слой, который появился позже, тоже получает выбранные цвета
map.getLayers().on('add', (e) => {
  if (e.element === polygonsLayer || e.element === geojsonLayer) {
    e.element.setStyle(makePolygonStyle());
  }
});
// ===== КОНЕЦ НОВОГО =====

// ===== НОВОЕ: координаты курсора, масштабная линейка, полный экран =====
// Координаты под курсором в градусах (EPSG:4326), 5 знаков после запятой
map.addControl(new ol.control.MousePosition({
  coordinateFormat: (c) => 'Долгота: ' + c[0].toFixed(5) + '  Широта: ' + c[1].toFixed(5),
  projection: 'EPSG:4326',
  target: document.getElementById('mousePosition'),
  placeholder: 'наведите на карту',
}));

// Масштабная линейка
map.addControl(new ol.control.ScaleLine({
  bar: true,      // «шахматная» линейка
  text: true,     // подпись 1 : 50 000
  minWidth: 120,
}));

// Кнопка «на весь экран» (правый верхний угол)
map.addControl(new ol.control.FullScreen());
// ===== КОНЕЦ НОВОГО =====


