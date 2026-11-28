/* =========================================================
   Interactive Logic for Moscow Shortlist <= 25M RUB
   ========================================================= */

(function () {
  const STORAGE_KEYS = {
    favs: 'msk25m_favorites_v1',
    notes: 'msk25m_notes_v1',
    checklist: 'msk25m_checklist_v1'
  };

  const state = {
    echelon: 'all',
    finish: 'all',
    keys: 'all',
    metro: 'all',
    sort: 'rank',
    matrixSortKey: 'rank',
    matrixSortDir: 'asc',
    compareIds: [],
    favorites: loadJSON(STORAGE_KEYS.favs, []),
    notes: loadJSON(STORAGE_KEYS.notes, {}),
    checklist: loadJSON(STORAGE_KEYS.checklist, {}),
    activeMapId: 'moments',
    showReserveOnMap: true,
    showRejectedOnMap: false,
    activePresetId: 'simvol37'
  };

  let map = null;
  let yandexSchemeLayer = null;
  let yandexSatelliteLayer = null;
  let shortlistLayer = null;
  let reserveLayer = null;
  let rejectedLayer = null;
  let pendingPopupZoom = null;
  const markerMap = new Map();

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // ignore storage quota / private mode errors
    }
  }

  function fmtRubM(val) {
    return val.toFixed(2).replace('.', ',') + ' млн ₽';
  }

  function fmtThousands(rub) {
    return Math.round(rub / 1000).toLocaleString('ru-RU') + ' тыс. ₽';
  }

  /* ---------------- Map (Yandex Tiles in EPSG:3395) ---------------- */
  function initMap() {
    if (typeof L === 'undefined') return;
    map = L.map('moscowMap', {
      crs: L.CRS.EPSG3395,
      center: [55.745, 37.575],
      zoom: 11,
      minZoom: 9,
      maxZoom: 18,
      scrollWheelZoom: false
    });

    yandexSchemeLayer = L.tileLayer(
      'https://core-renderer-tiles.maps.yandex.net/tiles?l=map&x={x}&y={y}&z={z}&scale=2&lang=ru_RU',
      {
        minZoom: 9,
        maxZoom: 18,
        tileSize: 256,
        attribution: '&copy; <a href="https://yandex.ru/maps" target="_blank" rel="noopener">Яндекс Карты</a>'
      }
    ).addTo(map);

    yandexSatelliteLayer = L.tileLayer(
      'https://core-sat.maps.yandex.net/tiles?l=sat&x={x}&y={y}&z={z}&lang=ru_RU',
      {
        minZoom: 9,
        maxZoom: 18,
        tileSize: 256,
        attribution: '&copy; <a href="https://yandex.ru/maps" target="_blank" rel="noopener">Яндекс Карты (Спутник)</a>'
      }
    );

    shortlistLayer = L.layerGroup().addTo(map);
    reserveLayer = L.layerGroup().addTo(map);
    rejectedLayer = L.layerGroup();

    const popupOptions = {
      autoPan: false,
      maxWidth: 290
    };

    // Shortlist markers
    SHORTLIST_DATA.forEach((item) => {
      const cls = item.echelon === 1 ? 'pin-e1' : 'pin-e2';
      const icon = L.divIcon({
        className: 'custom-pin-wrap',
        html: `<div class="custom-pin ${cls}"><span>${item.rank}</span></div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 32],
        popupAnchor: [0, -30]
      });

      const marker = L.marker(item.coords, { icon }).addTo(shortlistLayer);
      marker.bindPopup(`
        <div class="popup-title">${item.name}</div>
        <div class="popup-sub">${item.developer} · ${item.district}</div>
        <div class="popup-stats">
          <div class="popup-stat">Цена (акция)<b>${item.priceLabel}</b></div>
          <div class="popup-stat">Базовый прайс<b>${item.baseLabel}</b></div>
          <div class="popup-stat">Потолки<b>${item.ceilingDisplay.split(' ')[0]} м</b></div>
          <div class="popup-stat">Рельсы<b>${item.walkMin} мин пешком</b></div>
        </div>
        <div class="popup-note">${item.badge}. Ключи: ${item.keysLabel}.</div>
        <div class="popup-actions">
          <button type="button" class="popup-btn popup-btn-primary" data-popup-jump="${item.id}">К разбору ↓</button>
          <a class="popup-btn" href="${item.yandexMapUrl}" target="_blank" rel="noopener">Яндекс Карты ↗</a>
        </div>
      `, popupOptions);

      marker.on('click', () => {
        state.activeMapId = item.id;
        renderMapSidebar();
      });

      markerMap.set(item.id, marker);
    });

    // Reserve marker
    const resIcon = L.divIcon({
      className: 'custom-pin-wrap',
      html: `<div class="custom-pin pin-res"><span>Р</span></div>`,
      iconSize: [34, 34],
      iconAnchor: [17, 32],
      popupAnchor: [0, -30]
    });
    const resMarker = L.marker(RESERVE_DATA.coords, { icon: resIcon }).addTo(reserveLayer);
    resMarker.bindPopup(`
      <div class="popup-title">${RESERVE_DATA.name} (Резерв)</div>
      <div class="popup-sub">${RESERVE_DATA.developer} · ${RESERVE_DATA.district}</div>
      <div class="popup-stats">
        <div class="popup-stat">Цена<b>${RESERVE_DATA.priceLabel}</b></div>
        <div class="popup-stat">Потолки<b>${RESERVE_DATA.ceilings}</b></div>
      </div>
      <div class="popup-note">1-я линия канала им. Москвы, но в бюджете только 4–5 эт., 15–20+ мин до м. «Беломорская».</div>
      <div class="popup-actions">
        <button type="button" class="popup-btn popup-btn-primary" data-popup-jump="reserve">К карточке ↓</button>
        <a class="popup-btn" href="${RESERVE_DATA.yandexMapUrl}" target="_blank" rel="noopener">Яндекс Карты ↗</a>
      </div>
    `, popupOptions);
    resMarker.on('click', () => {
      state.activeMapId = RESERVE_DATA.id;
      renderMapSidebar();
    });
    markerMap.set(RESERVE_DATA.id, resMarker);

    // Rejected markers
    const addRejectedPin = (coords, title, dev, reason) => {
      const rejIcon = L.divIcon({
        className: 'custom-pin-wrap',
        html: `<div class="custom-pin pin-rej"><span>✕</span></div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
        popupAnchor: [0, -14]
      });
      const m = L.marker(coords, { icon: rejIcon }).addTo(rejectedLayer);
      m.bindPopup(`
        <div class="popup-title" style="color:#b43434;">Отсеян: ${title}</div>
        <div class="popup-sub">${dev}</div>
        <div class="popup-note">${reason}</div>
      `, popupOptions);
      return m;
    };

    // Always center the opened popup card completely inside the map viewport
    map.on('popupopen', (e) => {
      const popup = e.popup;
      const latlng = popup.getLatLng();
      if (!latlng) return;
      const targetZoom = pendingPopupZoom !== null ? pendingPopupZoom : map.getZoom();
      pendingPopupZoom = null;

      requestAnimationFrame(() => {
        const mapHeight = map.getSize().y || 440;
        const popupEl = popup.getElement();
        const popupH = popupEl ? popupEl.offsetHeight : 230;
        const maxShift = Math.max(40, Math.round(mapHeight / 2 - 46));
        const shiftY = Math.min(Math.round(popupH / 2 + 16), maxShift);

        const pt = map.project(latlng, targetZoom);
        pt.y -= shiftY;
        const centeredLatLng = map.unproject(pt, targetZoom);
        map.setView(centeredLatLng, targetZoom, { animate: true, duration: 0.45 });
      });
    });

    REJECTED_QUALITY.forEach((r) => {
      if (r.coordsAlt) {
        const m1 = addRejectedPin(r.coords, 'Верейская 41', 'Самолёт', r.reason);
        addRejectedPin(r.coordsAlt, 'Прокшино', 'А101', r.reason);
        markerMap.set(r.id, m1);
      } else {
        const m = addRejectedPin(r.coords, r.name, r.developer, r.reason);
        markerMap.set(r.id, m);
      }
    });

    // Delegate popup button clicks
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-popup-jump]');
      if (!btn) return;
      const targetId = btn.getAttribute('data-popup-jump');
      jumpToCard(targetId);
    });

    // Map toggles
    document.getElementById('toggleReserveMap').addEventListener('change', (e) => {
      state.showReserveOnMap = e.target.checked;
      if (state.showReserveOnMap) reserveLayer.addTo(map);
      else map.removeLayer(reserveLayer);
      renderMapSidebar();
    });

    document.getElementById('toggleRejectedMap').addEventListener('change', (e) => {
      state.showRejectedOnMap = e.target.checked;
      if (state.showRejectedOnMap) rejectedLayer.addTo(map);
      else map.removeLayer(rejectedLayer);
    });

    document.getElementById('resetMapViewBtn').addEventListener('click', () => {
      map.flyTo([55.745, 37.575], 11, { duration: 0.7 });
    });

    document.querySelectorAll('[data-map-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const style = btn.dataset.mapStyle;
        document.querySelectorAll('[data-map-style]').forEach((b) => b.classList.toggle('active', b === btn));
        if (style === 'satellite') {
          if (map.hasLayer(yandexSchemeLayer)) map.removeLayer(yandexSchemeLayer);
          if (!map.hasLayer(yandexSatelliteLayer)) yandexSatelliteLayer.addTo(map);
        } else {
          if (map.hasLayer(yandexSatelliteLayer)) map.removeLayer(yandexSatelliteLayer);
          if (!map.hasLayer(yandexSchemeLayer)) yandexSchemeLayer.addTo(map);
        }
      });
    });

    renderMapSidebar();
  }

  function renderMapSidebar() {
    const container = document.getElementById('mapSidebar');
    const itemsHTML = SHORTLIST_DATA.map((item) => {
      const pinCls = item.echelon === 1 ? 'pin-e1' : 'pin-e2';
      const activeCls = state.activeMapId === item.id ? 'active' : '';
      return `
        <button type="button" class="map-item ${activeCls}" data-map-focus="${item.id}">
          <div class="map-item-top">
            <div class="map-item-title">
              <span class="pin-num ${pinCls}">${item.rank}</span>
              <span>${item.name.replace('ЖК ', '')}</span>
            </div>
            <span class="map-item-price">от ${item.priceMin.toFixed(2).replace('.', ',')} млн</span>
          </div>
          <div class="map-item-meta">
            <span>${item.district}</span>
            <span>· ${item.walkMin} мин рельсы</span>
            <span>· ${item.finishType === 'whitebox' ? 'White box' : 'Без отд.'}</span>
          </div>
        </button>
      `;
    }).join('');

    const reserveHTML = state.showReserveOnMap
      ? `
        <button type="button" class="map-item is-reserve ${state.activeMapId === RESERVE_DATA.id ? 'active' : ''}" data-map-focus="${RESERVE_DATA.id}">
          <div class="map-item-top">
            <div class="map-item-title">
              <span class="pin-num pin-res">Р</span>
              <span>Северный Порт</span>
            </div>
            <span class="map-item-price">от 22,3 млн</span>
          </div>
          <div class="map-item-meta">
            <span>Резерв · ${RESERVE_DATA.district}</span>
            <span>· потолки 3,15–3,3 м</span>
          </div>
        </button>
      `
      : '';

    container.innerHTML = itemsHTML + reserveHTML;
  }

  function focusOnMap(id, isRejected = false) {
    if (!map) return;
    if (isRejected && !state.showRejectedOnMap) {
      state.showRejectedOnMap = true;
      document.getElementById('toggleRejectedMap').checked = true;
      rejectedLayer.addTo(map);
    }
    const marker = markerMap.get(id);
    if (!marker) return;
    if (!isRejected) {
      state.activeMapId = id;
      renderMapSidebar();
    }
    const scrollTarget = window.innerWidth <= 1080
      ? document.querySelector('.map-stage')
      : document.getElementById('map-section');
    if (scrollTarget) {
      scrollTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    setTimeout(() => {
      pendingPopupZoom = Math.max(map.getZoom(), 13);
      if (marker.isPopupOpen()) {
        marker.closePopup();
      }
      marker.openPopup();
    }, 240);
  }

  /* ---------------- Price Chart ---------------- */
  function renderPriceChart() {
    const container = document.getElementById('priceChartContainer');
    const minScale = 17;
    const maxScale = 35;
    const toPct = (v) => Math.max(0, Math.min(100, ((v - minScale) / (maxScale - minScale)) * 100));
    const limitPct = toPct(25);
    const ticks = [18, 20, 22, 25, 28, 31, 34];

    const axisHTML = `
      <div class="chart-axis">
        <span>Комплекс</span>
        <div class="chart-axis-scale">
          ${ticks.map((t) => `<span class="axis-tick ${t === 25 ? 'axis-tick-limit' : ''}" style="left:${toPct(t)}%">${t} млн</span>`).join('')}
        </div>
        <span style="text-align:right;">Акция / База</span>
      </div>
    `;

    const sorted = [...SHORTLIST_DATA].sort((a, b) => a.priceMin - b.priceMin);
    const rowsHTML = sorted.map((item) => {
      const pMin = toPct(item.priceMin);
      const pMax = toPct(Math.max(item.priceMax, item.priceMin + 0.35));
      const bMin = toPct(item.baseMin);
      const bMax = toPct(item.baseMax);
      const eCls = item.echelon === 1 ? 'e1' : 'e2';
      const reserveRub = Math.max(0, 25 - item.priceMin);

      return `
        <div class="chart-row" data-jump="${item.id}" title="Нажмите, чтобы перейти к разбору ${item.name}">
          <div class="chart-label">
            <strong>${item.name}</strong>
            <span>${item.echelon === 1 ? `Запас ~${reserveRub.toFixed(1).replace('.', ',')} млн ₽ на ремонт` : item.finish}</span>
          </div>
          <div class="chart-track">
            <div class="limit-line" style="left:${limitPct}%"></div>
            <div class="chart-bridge" style="left:${pMin}%; width:${Math.max(2, bMin - pMin)}%;"></div>
            <div class="chart-base-bar" style="left:${bMin}%; width:${Math.max(1.8, bMax - bMin)}%;" title="Базовый прайс ${item.baseLabel}"></div>
            <div class="chart-promo-bar ${eCls}" style="left:${pMin}%; width:${Math.max(2.2, pMax - pMin)}%;"></div>
            <div class="chart-dot chart-dot-promo ${eCls}" style="left:${pMin}%" title="Цена со скидкой от ${fmtRubM(item.priceMin)}"></div>
            <div class="chart-dot chart-dot-base" style="left:${bMin}%" title="Базовый прайс от ${fmtRubM(item.baseMin)}"></div>
          </div>
          <div class="chart-values">
            <b>${item.priceLabel}</b>
            <span>база ${item.baseLabel}</span>
          </div>
        </div>
      `;
    }).join('');

    container.innerHTML = axisHTML + rowsHTML;
  }

  /* ---------------- Comparison Matrix ---------------- */
  function renderMatrixTable() {
    const tbody = document.getElementById('matrixTableBody');
    const dir = state.matrixSortDir === 'asc' ? 1 : -1;
    const key = state.matrixSortKey;

    const sorted = [...SHORTLIST_DATA].sort((a, b) => (a[key] - b[key]) * dir);

    tbody.innerHTML = sorted.map((item) => {
      const checked = state.compareIds.includes(item.id) ? 'checked' : '';
      const relCls = item.reliabilityStatus === 'good' ? 'status-good' : 'status-warn';
      const baseFits = item.baseMin <= 25;

      return `
        <tr>
          <td>
            <input type="checkbox" class="compare-check" data-compare-id="${item.id}" ${checked} aria-label="Сравнить ${item.name}" />
          </td>
          <td>
            <button type="button" class="matrix-name-btn" data-jump="${item.id}">${item.name}</button>
            <div class="muted" style="font-size:0.78rem;">${item.district} · ${item.developer}</div>
          </td>
          <td class="mono"><strong>${item.priceLabel}</strong></td>
          <td class="mono">
            ${item.baseLabel}
            <div><span class="status-badge ${baseFits ? 'status-good' : 'status-warn'}" style="margin-top:4px;">${baseFits ? 'Влезает в 25 млн' : 'Выше 25 млн'}</span></div>
          </td>
          <td class="mono">
            ${item.ceilingDisplay}
            ${item.ceilingWarn ? '<div><span class="status-badge status-warn" style="margin-top:4px;">Сверить в ДДУ</span></div>' : ''}
          </td>
          <td>
            <strong>${item.walkMin} мин</strong>
            <div class="muted" style="font-size:0.77rem;">${item.walkLabel.replace(/^\d+–?\d*\s*мин\s*/i, '')}</div>
          </td>
          <td class="mono">${item.keysLabel}</td>
          <td>${item.finish}</td>
          <td><span class="status-badge ${relCls}">${item.reliabilityLabel}</span></td>
          <td style="font-size:0.81rem; color:#4a515d;">${item.mainRisk}</td>
        </tr>
      `;
    }).join('');
  }

  /* ---------------- Shortlist Cards ---------------- */
  function getFilteredShortlist() {
    let list = SHORTLIST_DATA.filter((item) => {
      if (state.echelon !== 'all' && String(item.echelon) !== state.echelon) return false;
      if (state.finish !== 'all' && item.finishType !== state.finish) return false;
      if (state.keys === '2027' && item.keysYear > 2027) return false;
      if (state.keys === '2028' && item.keysYear !== 2028) return false;
      if (state.keys === '2029' && item.keysYear < 2029) return false;
      if (state.metro === '10' && item.walkMin > 10) return false;
      return true;
    });

    switch (state.sort) {
      case 'priceAsc': list.sort((a, b) => a.priceMin - b.priceMin); break;
      case 'baseAsc': list.sort((a, b) => a.baseMin - b.baseMin); break;
      case 'ceilingDesc': list.sort((a, b) => b.ceilingMin - a.ceilingMin); break;
      case 'walkAsc': list.sort((a, b) => a.walkMin - b.walkMin); break;
      case 'keysAsc': list.sort((a, b) => a.keysYear - b.keysYear); break;
      default: list.sort((a, b) => a.rank - b.rank);
    }
    return list;
  }

  function renderShortlistCards() {
    const grid = document.getElementById('shortlistGrid');
    const items = getFilteredShortlist();

    if (!items.length) {
      grid.innerHTML = `
        <div class="card" style="grid-column: 1 / -1; text-align:center; padding: 36px;">
          <h3 style="margin:0 0 8px;">Нет комплексов по выбранной комбинации фильтров</h3>
          <p class="muted" style="margin-bottom:14px;">Попробуйте ослабить один из критериев (например, срок ключей или наличие white box).</p>
          <button type="button" class="btn-small" id="resetFiltersBtn">Сбросить все фильтры</button>
        </div>
      `;
      document.getElementById('resetFiltersBtn').addEventListener('click', resetFilters);
      return;
    }

    grid.innerHTML = items.map((item) => {
      const isFav = state.favorites.includes(item.id);
      const isComp = state.compareIds.includes(item.id);
      const savedNote = state.notes[item.id] || '';
      const rankCls = item.echelon === 1 ? 'rank-e1' : 'rank-e2';
      const echTag = item.echelon === 1
        ? '<span class="pill-tag tag-e1">1-й эшелон · запас на ремонт</span>'
        : '<span class="pill-tag tag-e2">2-й эшелон · класс / white box</span>';

      return `
        <article class="zhk-card echelon-${item.echelon}" id="card-${item.id}">
          <div class="zhk-head">
            <div class="zhk-title-block">
              <div class="zhk-badges">
                <span class="rank-pill ${rankCls}">#${item.rank}</span>
                ${echTag}
              </div>
              <h3 class="zhk-title">${item.name}</h3>
              <div class="zhk-dev">${item.developer} · ${item.district} · ${item.address}</div>
            </div>
            <div class="card-tools">
              <button type="button" class="tool-btn ${isFav ? 'active-star' : ''}" data-fav-id="${item.id}" title="В избранное">
                ${isFav ? '★' : '☆'}
              </button>
              <button type="button" class="tool-btn ${isComp ? 'active-compare' : ''}" data-compare-btn="${item.id}">
                ${isComp ? '✓ В сравн.' : '+ Сравнить'}
              </button>
              <button type="button" class="tool-btn" data-show-map="${item.id}" title="Показать на карте">
                На карте
              </button>
            </div>
          </div>

          <p class="zhk-verdict">${item.verdict}</p>

          <div class="kpi-grid">
            <div class="kpi-box">
              <span class="kpi-label">Акция (100%)</span>
              <span class="kpi-val">${item.priceLabel}</span>
              <span class="kpi-sub">база ${item.baseLabel}</span>
            </div>
            <div class="kpi-box">
              <span class="kpi-label">Потолки</span>
              <span class="kpi-val">${item.ceilingDisplay.split(' ')[0]} м</span>
              <span class="kpi-sub">${item.ceilingDisplay}</span>
            </div>
            <div class="kpi-box">
              <span class="kpi-label">Рельсы</span>
              <span class="kpi-val">${item.walkMin} мин</span>
              <span class="kpi-sub">${item.walkDetail}</span>
            </div>
            <div class="kpi-box">
              <span class="kpi-label">Ключи</span>
              <span class="kpi-val">${item.keysLabel}</span>
              <span class="kpi-sub">${item.finish}</span>
            </div>
          </div>

          <div class="lots-box">
            <div class="lots-title">
              <span>Подтверждённые лоты (ноябрь 2026)</span>
              <span>${item.areaRange}</span>
            </div>
            <div class="lots-list">
              ${item.lots.map((l) => `
                <div class="lot-row">
                  <span>${l.label}</span>
                  <span class="lot-price">${l.price}</span>
                </div>
              `).join('')}
            </div>
          </div>

          <div class="pros-cons">
            <div class="pc-col pc-pros">
              <div class="pc-head">＋ Плюсы</div>
              <ul class="pc-list">
                ${item.pros.map((p) => `<li>${p}</li>`).join('')}
              </ul>
            </div>
            <div class="pc-col pc-cons">
              <div class="pc-head">− Минусы и риски приёмки</div>
              <ul class="pc-list">
                ${item.cons.map((c) => `<li>${c}</li>`).join('')}
              </ul>
            </div>
          </div>

          <div class="audit-strip">
            <span><strong>Природа:</strong> ${item.nature}</span>
            <span><strong>Сроки и статус:</strong> ${item.reliabilityDetail}</span>
            <span><strong>Паркинг:</strong> ${item.parking}</span>
            <span><strong>Акция:</strong> ${item.discountNote}</span>
          </div>

          <div class="note-row">
            <input type="text" class="note-input" data-note-id="${item.id}" value="${escapeAttr(savedNote)}" placeholder="Личная заметка по ${item.name} (сохраняется автоматически)..." />
          </div>

          <div class="zhk-links">
            ${item.links.map((lk) => `
              <a class="link-chip ${lk.primary ? 'link-chip-primary' : ''}" href="${lk.url}" target="_blank" rel="noopener">${lk.label} ↗</a>
            `).join('')}
            <button type="button" class="link-chip" data-calc-zhk="${item.id}" style="cursor:pointer;">Ипотека 🧮</button>
          </div>
        </article>
      `;
    }).join('');
  }

  function renderReserveCard() {
    const host = document.getElementById('reserveContainer');
    host.innerHTML = `
      <div class="reserve-card" id="card-reserve">
        <div class="zhk-head" style="margin-bottom:10px;">
          <div class="zhk-title-block">
            <div class="zhk-badges">
              <span class="rank-pill rank-res">РЕЗЕРВ</span>
              <span class="pill-tag tag-res">На посмотреть · ${RESERVE_DATA.district}</span>
            </div>
            <h3 class="zhk-title">${RESERVE_DATA.name} (${RESERVE_DATA.developer})</h3>
            <div class="zhk-dev">${RESERVE_DATA.address} · ${RESERVE_DATA.nature}</div>
          </div>
          <div class="card-tools">
            <button type="button" class="tool-btn" data-show-map="${RESERVE_DATA.id}">На карте</button>
          </div>
        </div>
        <p style="margin:0 0 12px; font-size:0.9rem; color:#3d4450;">${RESERVE_DATA.summary}</p>
        <div class="zhk-links" style="border-top:none; padding-top:0;">
          <span class="status-badge status-warn mono">${RESERVE_DATA.priceLabel}</span>
          <span class="status-badge status-good mono">Потолки ${RESERVE_DATA.ceilings}</span>
          <span class="status-badge status-warn">${RESERVE_DATA.walkLabel}</span>
          ${RESERVE_DATA.links.map((lk) => `<a class="link-chip" href="${lk.url}" target="_blank" rel="noopener">${lk.label} ↗</a>`).join('')}
        </div>
      </div>
    `;
  }

  /* ---------------- Rejected Complexes ---------------- */
  function renderRejected() {
    const qGrid = document.getElementById('rejectedQualityGrid');
    qGrid.innerHTML = REJECTED_QUALITY.map((r) => `
      <article class="rej-card">
        <div class="rej-top">
          <div>
            <h3 class="rej-title">${r.name}</h3>
            <div class="rej-dev">${r.developer}</div>
          </div>
          <button type="button" class="btn-small" data-show-rej-map="${r.id}">На карте</button>
        </div>
        <div class="rej-flags">
          ${r.flags.map((f) => `<span class="flag-pill">${f}</span>`).join('')}
        </div>
        <div class="rej-split">
          <div class="rej-box rej-ad">
            <span>Чем привлекает в рекламе</span>
            ${r.ad}
          </div>
          <div class="rej-box rej-real">
            <span>Реальная причина отсева</span>
            ${r.reason}
          </div>
        </div>
      </article>
    `).join('');

    const bGrid = document.getElementById('rejectedBudgetGrid');
    bGrid.innerHTML = REJECTED_BUDGET.map((b) => `
      <article class="over-card">
        <h4>${b.name}</h4>
        <div class="muted" style="font-size:0.78rem;">${b.developer}</div>
        <div class="over-price">${b.price}</div>
        <div class="over-reason">${b.reason}</div>
        <a href="${b.url}" target="_blank" rel="noopener" style="font-size:0.79rem; font-weight:700; margin-top:auto;">Источник ↗</a>
      </article>
    `).join('');
  }

  /* ---------------- Mortgage Simulator ---------------- */
  function annuityMonthly(principalRub, annualPct, months) {
    if (principalRub <= 0) return 0;
    const r = annualPct / 100 / 12;
    if (r === 0) return principalRub / months;
    return principalRub * (r / (1 - Math.pow(1 + r, -months)));
  }

  function remainingPrincipal(principalRub, annualPct, totalMonths, paidMonths) {
    if (principalRub <= 0) return 0;
    const r = annualPct / 100 / 12;
    if (r === 0) return Math.max(0, principalRub * (1 - paidMonths / totalMonths));
    const powN = Math.pow(1 + r, totalMonths);
    const powK = Math.pow(1 + r, Math.min(paidMonths, totalMonths));
    return Math.max(0, principalRub * ((powN - powK) / (powN - 1)));
  }

  function initCalculator() {
    const presetsWrap = document.getElementById('calcPresets');
    presetsWrap.innerHTML = CALC_PRESETS.map((p) => `
      <button type="button" class="preset-btn ${p.id === state.activePresetId ? 'active' : ''}" data-preset="${p.id}">${p.label}</button>
    `).join('');

    presetsWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-preset]');
      if (!btn) return;
      const preset = CALC_PRESETS.find((p) => p.id === btn.dataset.preset);
      if (!preset) return;
      state.activePresetId = preset.id;
      document.getElementById('calcPromoPrice').value = preset.promo;
      document.getElementById('calcBasePrice').value = preset.base;
      document.getElementById('calcSubRate').value = preset.sub;
      presetsWrap.querySelectorAll('.preset-btn').forEach((b) => b.classList.toggle('active', b === btn));
      updateCalculator();
    });

    ['calcPromoPrice', 'calcBasePrice', 'calcDown', 'calcMarketRate', 'calcSubRate', 'calcYears', 'calcRefiYear'].forEach((id) => {
      document.getElementById(id).addEventListener('input', () => {
        if (id === 'calcPromoPrice' || id === 'calcBasePrice') {
          presetsWrap.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
        }
        updateCalculator();
      });
    });

    renderBankRates();
    updateCalculator();
  }

  function updateCalculator() {
    const promoM = parseFloat(document.getElementById('calcPromoPrice').value);
    const baseM = Math.max(promoM, parseFloat(document.getElementById('calcBasePrice').value));
    const downM = parseFloat(document.getElementById('calcDown').value);
    const marketRate = parseFloat(document.getElementById('calcMarketRate').value);
    const subRate = parseFloat(document.getElementById('calcSubRate').value);
    const years = parseInt(document.getElementById('calcYears').value, 10);
    const refiYears = parseInt(document.getElementById('calcRefiYear').value, 10);

    document.getElementById('calcPromoPriceVal').textContent = fmtRubM(promoM);
    document.getElementById('calcBasePriceVal').textContent = fmtRubM(baseM);
    document.getElementById('calcDownVal').textContent = fmtRubM(downM);
    document.getElementById('calcMarketRateVal').textContent = marketRate.toFixed(2).replace('.', ',') + '%';
    document.getElementById('calcSubRateVal').textContent = subRate.toFixed(2).replace('.', ',') + '%';
    document.getElementById('calcYearsVal').textContent = years + ' лет';
    document.getElementById('calcRefiYearVal').textContent = refiYears + (refiYears === 1 ? ' год' : refiYears < 5 ? ' года' : ' лет');

    const markupDiff = baseM - promoM;
    const markupPct = promoM > 0 ? (markupDiff / promoM) * 100 : 0;
    document.getElementById('calcMarkupInfo').textContent =
      `Наценка к цене со скидкой: +${markupPct.toFixed(1).replace('.', ',')}% (+${fmtRubM(markupDiff)})`;

    const totalMonths = years * 12;
    const refiMonths = Math.min(totalMonths, refiYears * 12);

    const loanMarket = Math.max(0, (promoM - downM) * 1e6);
    const loanSub = Math.max(0, (baseM - downM) * 1e6);

    const payMarket = annuityMonthly(loanMarket, marketRate, totalMonths);
    const paySub = annuityMonthly(loanSub, subRate, totalMonths);
    const monthlySavings = payMarket - paySub;

    const paidMarketN = payMarket * refiMonths;
    const paidSubN = paySub * refiMonths;
    const remMarketN = remainingPrincipal(loanMarket, marketRate, totalMonths, refiMonths);
    const remSubN = remainingPrincipal(loanSub, subRate, totalMonths, refiMonths);

    // Total economic cost up to refinancing (payments + remaining debt to refinance)
    const costMarketN = paidMarketN + remMarketN;
    const costSubN = paidSubN + remSubN;
    const netDiff = costMarketN - costSubN; // > 0 means subsidized wins!
    const subWins = netDiff > 0;

    // Also compute break-even year
    let breakEvenYears = null;
    for (let m = 1; m <= totalMonths; m++) {
      const cM = payMarket * m + remainingPrincipal(loanMarket, marketRate, totalMonths, m);
      const cS = paySub * m + remainingPrincipal(loanSub, subRate, totalMonths, m);
      if (cS <= cM) {
        breakEvenYears = (m / 12).toFixed(1).replace('.', ',');
        break;
      }
    }

    const resWrap = document.getElementById('calcResults');
    resWrap.innerHTML = `
      <div class="calc-cards-row">
        <div class="scenario-box ${!subWins ? 'winner' : ''}">
          <div class="scenario-head">
            <span class="scenario-title">Рыночная ${marketRate.toFixed(2).replace('.', ',')}% (со скидкой)</span>
            ${!subWins ? '<span class="winner-pill">Выгоднее</span>' : ''}
          </div>
          <div class="scenario-monthly">${fmtThousands(payMarket)} <span>/ мес</span></div>
          <div class="scenario-lines">
            <div class="scenario-line"><span>Тело кредита</span><b>${fmtRubM(loanMarket / 1e6)}</b></div>
            <div class="scenario-line"><span>Выплаты за ${refiYears} г.</span><b>${fmtRubM(paidMarketN / 1e6)}</b></div>
            <div class="scenario-line"><span>Остаток долга к рефинанс.</span><b>${fmtRubM(remMarketN / 1e6)}</b></div>
            <div class="scenario-line"><span>Итого нагрузка за ${refiYears} г.</span><b>${fmtRubM(costMarketN / 1e6)}</b></div>
          </div>
        </div>

        <div class="scenario-box ${subWins ? 'winner' : ''}">
          <div class="scenario-head">
            <span class="scenario-title">Субсидия ${subRate.toFixed(1).replace('.', ',')}% (от базы)</span>
            ${subWins ? '<span class="winner-pill">Выгоднее</span>' : ''}
          </div>
          <div class="scenario-monthly">${fmtThousands(paySub)} <span>/ мес</span></div>
          <div class="scenario-lines">
            <div class="scenario-line"><span>Тело кредита</span><b>${fmtRubM(loanSub / 1e6)}</b></div>
            <div class="scenario-line"><span>Выплаты за ${refiYears} г.</span><b>${fmtRubM(paidSubN / 1e6)}</b></div>
            <div class="scenario-line"><span>Остаток долга к рефинанс.</span><b>${fmtRubM(remSubN / 1e6)}</b></div>
            <div class="scenario-line"><span>Итого нагрузка за ${refiYears} г.</span><b>${fmtRubM(costSubN / 1e6)}</b></div>
          </div>
        </div>
      </div>

      <div class="verdict-banner ${!subWins ? 'warn' : ''}">
        <strong>
          ${subWins
            ? `На горизонте ${refiYears} лет выигрывает субсидированная ставка ${subRate.toFixed(1).replace('.', ',')}% (+${fmtRubM(netDiff / 1e6)})`
            : `На горизонте ${refiYears} лет выгоднее рыночная ипотека от цены со скидкой (+${fmtRubM(Math.abs(netDiff) / 1e6)})`
          }
        </strong>
        Разница ежемесячного платежа: <b>${monthlySavings >= 0 ? 'субсидия ниже на ' + fmtThousands(monthlySavings) : 'рыночная ниже на ' + fmtThousands(Math.abs(monthlySavings))}/мес</b>,
        но тело долга при субсидии сразу выше на <b>${fmtRubM(markupDiff)}</b>.
        ${breakEvenYears
          ? `Точка паритета (когда экономия на платежах перекрывает наценку в теле долга) наступает через <b>~${breakEvenYears} лет</b>.`
          : 'При такой наценке субсидия не окупается за весь срок кредита.'}
        ${baseM > 25 ? ' <span style="color:#b43434; font-weight:700;">Внимание: базовый прайс пробивает лимит 25 млн ₽.</span>' : ''}
      </div>
    `;
  }

  function renderBankRates() {
    const wrap = document.getElementById('bankRatesList');
    const minR = 14.5;
    const maxR = 20.0;
    wrap.innerHTML = BANK_RATES.map((b) => {
      const pct = Math.min(100, Math.max(12, ((b.rate - minR) / (maxR - minR)) * 100));
      const cls = b.type === 'avg' ? 'is-avg' : b.type === 'high' ? 'is-high' : '';
      return `
        <button type="button" class="bank-row ${cls}" data-bank-rate="${b.rate}" title="Подставить ставку ${b.rate}% в калькулятор">
          <span class="bank-name">${b.name}</span>
          <span class="bank-bar-track"><span class="bank-bar-fill" style="width:${pct}%"></span></span>
          <span class="bank-val">${b.rate.toFixed(2).replace('.', ',')}%</span>
        </button>
      `;
    }).join('');

    wrap.addEventListener('click', (e) => {
      const row = e.target.closest('[data-bank-rate]');
      if (!row) return;
      const rate = parseFloat(row.dataset.bankRate);
      const slider = document.getElementById('calcMarketRate');
      slider.value = rate;
      updateCalculator();
      document.getElementById('finance-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  /* ---------------- Deadlines, Checklist, Sources ---------------- */
  function renderDeadlines() {
    const grid = document.getElementById('deadlinesGrid');
    grid.innerHTML = DEADLINES.map((d) => `
      <div class="deadline-card ${d.urgent ? 'urgent' : ''}">
        <span class="deadline-date">${d.date}</span>
        <div class="deadline-title">${d.title}</div>
        <div class="deadline-desc">${d.desc}</div>
      </div>
    `).join('');
  }

  function renderChecklist() {
    const wrap = document.getElementById('checklistItems');
    wrap.innerHTML = CHECKLIST_ITEMS.map((item) => {
      const done = Boolean(state.checklist[item.id]);
      return `
        <label class="check-item ${done ? 'done' : ''}">
          <input type="checkbox" data-check-id="${item.id}" ${done ? 'checked' : ''} />
          <div>
            <span class="check-title">${item.title}</span>
            <span class="check-desc">${item.desc}</span>
          </div>
        </label>
      `;
    }).join('');
    updateChecklistProgress();
  }

  function updateChecklistProgress() {
    const total = CHECKLIST_ITEMS.length;
    const done = CHECKLIST_ITEMS.filter((i) => state.checklist[i.id]).length;
    document.getElementById('checklistProgressText').textContent = `${done} / ${total} выполнено`;
    document.getElementById('checklistProgressFill').style.width = `${(done / total) * 100}%`;
  }

  function renderSources(query = '') {
    const q = query.trim().toLowerCase();
    const grid = document.getElementById('sourcesGrid');
    const html = SOURCE_GROUPS.map((grp) => {
      const filteredLinks = grp.links.filter((l) => !q || l.label.toLowerCase().includes(q) || grp.title.toLowerCase().includes(q));
      if (!filteredLinks.length) return '';
      return `
        <div class="source-group">
          <h4>${grp.title}</h4>
          <ul class="source-links">
            ${filteredLinks.map((l) => `<li><a href="${l.url}" target="_blank" rel="noopener">${l.label} ↗</a></li>`).join('')}
          </ul>
        </div>
      `;
    }).filter(Boolean).join('');

    grid.innerHTML = html || '<p class="muted" style="grid-column:1/-1;">Ничего не найдено по вашему запросу.</p>';
  }

  /* ---------------- Compare & Favorites Modals ---------------- */
  function toggleCompare(id) {
    const idx = state.compareIds.indexOf(id);
    if (idx >= 0) {
      state.compareIds.splice(idx, 1);
    } else {
      if (state.compareIds.length >= 3) {
        state.compareIds.shift();
      }
      state.compareIds.push(id);
    }
    syncHeaderBadges();
    renderMatrixTable();
    renderShortlistCards();
  }

  function toggleFavorite(id) {
    const idx = state.favorites.indexOf(id);
    if (idx >= 0) state.favorites.splice(idx, 1);
    else state.favorites.push(id);
    saveJSON(STORAGE_KEYS.favs, state.favorites);
    syncHeaderBadges();
    renderShortlistCards();
  }

  function syncHeaderBadges() {
    const favCount = document.getElementById('favoritesCount');
    const compCount = document.getElementById('compareCount');
    const compBtn = document.getElementById('openCompareDrawerBtn');
    favCount.textContent = state.favorites.length;
    compCount.textContent = state.compareIds.length;
    compBtn.disabled = state.compareIds.length < 2;
  }

  function openCompareModal() {
    const selected = state.compareIds.map((id) => SHORTLIST_DATA.find((x) => x.id === id)).filter(Boolean);
    if (selected.length < 2) return;

    const rows = [
      { label: 'Округ и девелопер', fn: (x) => `<strong>${x.district}</strong><br><span class="muted">${x.developer}</span>` },
      { label: 'Эшелон', fn: (x) => x.echelon === 1 ? '<span class="status-badge status-good">1-й · запас на ремонт</span>' : '<span class="pill-tag tag-e2">2-й · класс / white box</span>' },
      { label: 'Цена со скидкой (100%)', fn: (x) => `<strong class="mono">${x.priceLabel}</strong>` },
      { label: 'Базовый прайс', fn: (x) => `<span class="mono">${x.baseLabel}</span><br><span class="muted">${x.baseMin <= 25 ? 'Влезает в 25 млн' : 'Пробивает 25 млн'}</span>` },
      { label: 'Площади и отделка', fn: (x) => `${x.areaRange} · <strong>${x.finish}</strong>` },
      { label: 'Потолки', fn: (x) => `<span class="mono">${x.ceilingDisplay}</span>` },
      { label: 'Рельсовый транспорт', fn: (x) => `<strong>${x.walkLabel}</strong><br><span class="muted">${x.walkDetail}</span>` },
      { label: 'Срок сдачи и ключи', fn: (x) => `<strong class="mono">${x.keysLabel}</strong><br><span class="muted">${x.handoverDetail}</span>` },
      { label: 'Парк / вода', fn: (x) => x.nature },
      { label: 'Надёжность', fn: (x) => `<strong>${x.reliabilityLabel}</strong><br><span class="muted">${x.reliabilityDetail}</span>` },
      { label: 'Паркинг', fn: (x) => x.parking },
      { label: 'Главный риск', fn: (x) => `<span style="color:#b43434; font-weight:600;">${x.mainRisk}</span>` }
    ];

    const body = document.getElementById('compareModalBody');
    body.innerHTML = `
      <div style="overflow-x:auto;">
        <table class="compare-table">
          <thead>
            <tr>
              <th>Параметр</th>
              ${selected.map((x) => `<th style="background:#fff; color:#171a1f; font-size:0.98rem; text-transform:none;">${x.name}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${rows.map((r) => `
              <tr>
                <th>${r.label}</th>
                ${selected.map((x) => `<td>${r.fn(x)}</td>`).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
    document.getElementById('compareModal').classList.remove('hidden');
  }

  function openFavoritesModal() {
    const body = document.getElementById('favoritesModalBody');
    const favItems = state.favorites.map((id) => SHORTLIST_DATA.find((x) => x.id === id)).filter(Boolean);
    if (!favItems.length) {
      body.innerHTML = '<p class="muted">Пока нет избранных ЖК. Нажмите ☆ на карточке любого комплекса, чтобы добавить его сюда.</p>';
    } else {
      body.innerHTML = favItems.map((x) => `
        <div class="fav-item">
          <div>
            <strong>${x.name}</strong> · <span class="mono">${x.priceLabel}</span>
            <div class="muted" style="font-size:0.8rem;">${x.district} · ${x.walkLabel} · ключи ${x.keysLabel}</div>
            ${state.notes[x.id] ? `<div style="margin-top:6px; font-size:0.84rem; color:#18644c;">📝 ${escapeHTML(state.notes[x.id])}</div>` : ''}
          </div>
          <div style="display:flex; gap:6px; flex-shrink:0;">
            <button type="button" class="btn-small" data-fav-jump="${x.id}">Открыть</button>
            <button type="button" class="btn-small" data-fav-remove="${x.id}">Убрать</button>
          </div>
        </div>
      `).join('');
    }
    document.getElementById('favoritesModal').classList.remove('hidden');
  }

  /* ---------------- Utilities & Events ---------------- */
  function jumpToCard(id) {
    if (id === 'reserve') {
      const el = document.getElementById('card-reserve');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    let card = document.getElementById('card-' + id);
    if (!card) {
      resetFilters();
      card = document.getElementById('card-' + id);
    }
    if (!card) return;
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    card.classList.remove('flash-highlight');
    void card.offsetWidth;
    card.classList.add('flash-highlight');
    setTimeout(() => card.classList.remove('flash-highlight'), 1800);
  }

  function resetFilters() {
    state.echelon = 'all';
    state.finish = 'all';
    state.keys = 'all';
    state.metro = 'all';
    state.sort = 'rank';
    document.getElementById('sortSelect').value = 'rank';
    document.querySelectorAll('.filter-bar .filter-chip').forEach((chip) => {
      const isAll = Object.values(chip.dataset).includes('all');
      chip.classList.toggle('active', isAll);
    });
    renderShortlistCards();
  }

  function escapeHTML(str) {
    return str.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function escapeAttr(str) {
    return escapeHTML(str);
  }

  function bindGlobalEvents() {
    // Jump buttons (hero quick picks, chart rows, matrix links)
    document.addEventListener('click', (e) => {
      const jump = e.target.closest('[data-jump]');
      if (jump) {
        jumpToCard(jump.dataset.jump);
        return;
      }

      const mapFocus = e.target.closest('[data-map-focus]');
      if (mapFocus) {
        focusOnMap(mapFocus.dataset.mapFocus, false);
        return;
      }

      const showMap = e.target.closest('[data-show-map]');
      if (showMap) {
        focusOnMap(showMap.dataset.showMap, false);
        return;
      }

      const showRejMap = e.target.closest('[data-show-rej-map]');
      if (showRejMap) {
        focusOnMap(showRejMap.dataset.showRejMap, true);
        return;
      }

      const calcZhk = e.target.closest('[data-calc-zhk]');
      if (calcZhk) {
        const preset = CALC_PRESETS.find((p) => p.zhkId === calcZhk.dataset.calcZhk);
        if (preset) {
          state.activePresetId = preset.id;
          document.getElementById('calcPromoPrice').value = preset.promo;
          document.getElementById('calcBasePrice').value = preset.base;
          document.getElementById('calcSubRate').value = preset.sub;
          document.querySelectorAll('#calcPresets .preset-btn').forEach((b) => {
            b.classList.toggle('active', b.dataset.preset === preset.id);
          });
          updateCalculator();
          document.getElementById('finance-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        return;
      }

      const favBtn = e.target.closest('[data-fav-id]');
      if (favBtn) {
        toggleFavorite(favBtn.dataset.favId);
        return;
      }

      const compBtn = e.target.closest('[data-compare-btn]');
      if (compBtn) {
        toggleCompare(compBtn.dataset.compareBtn);
        return;
      }

      const favJump = e.target.closest('[data-fav-jump]');
      if (favJump) {
        document.getElementById('favoritesModal').classList.add('hidden');
        jumpToCard(favJump.dataset.favJump);
        return;
      }

      const favRemove = e.target.closest('[data-fav-remove]');
      if (favRemove) {
        toggleFavorite(favRemove.dataset.favRemove);
        openFavoritesModal();
      }
    });

    // Matrix checkboxes & column sort
    document.getElementById('matrixTableBody').addEventListener('change', (e) => {
      const cb = e.target.closest('.compare-check');
      if (cb) toggleCompare(cb.dataset.compareId);
    });

    document.querySelectorAll('#matrixTable th.sortable').forEach((th) => {
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        if (state.matrixSortKey === key) {
          state.matrixSortDir = state.matrixSortDir === 'asc' ? 'desc' : 'asc';
        } else {
          state.matrixSortKey = key;
          state.matrixSortDir = 'asc';
        }
        renderMatrixTable();
      });
    });

    // Filter chips
    const setupChipGroup = (containerId, stateKey, dataAttr) => {
      document.getElementById(containerId).addEventListener('click', (e) => {
        const chip = e.target.closest('.filter-chip');
        if (!chip) return;
        state[stateKey] = chip.dataset[dataAttr];
        document.querySelectorAll(`#${containerId} .filter-chip`).forEach((c) => c.classList.toggle('active', c === chip));
        renderShortlistCards();
      });
    };
    setupChipGroup('echelonFilters', 'echelon', 'echelon');
    setupChipGroup('finishFilters', 'finish', 'finish');
    setupChipGroup('keysFilters', 'keys', 'keys');
    setupChipGroup('metroFilters', 'metro', 'metro');

    document.getElementById('sortSelect').addEventListener('change', (e) => {
      state.sort = e.target.value;
      renderShortlistCards();
    });

    // Personal notes autosave
    document.getElementById('shortlistGrid').addEventListener('input', (e) => {
      const input = e.target.closest('[data-note-id]');
      if (!input) return;
      state.notes[input.dataset.noteId] = input.value;
      saveJSON(STORAGE_KEYS.notes, state.notes);
    });

    // Rejected tabs
    document.querySelectorAll('[data-rej-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.rejTab;
        document.querySelectorAll('[data-rej-tab]').forEach((t) => {
          const isActive = t === tab;
          t.classList.toggle('active', isActive);
          t.setAttribute('aria-selected', String(isActive));
        });
        document.getElementById('rejectedQualityGrid').classList.toggle('hidden', target !== 'quality');
        document.getElementById('rejectedBudgetGrid').classList.toggle('hidden', target !== 'budget');
      });
    });

    // Checklist persistence
    document.getElementById('checklistItems').addEventListener('change', (e) => {
      const cb = e.target.closest('[data-check-id]');
      if (!cb) return;
      state.checklist[cb.dataset.checkId] = cb.checked;
      saveJSON(STORAGE_KEYS.checklist, state.checklist);
      cb.closest('.check-item').classList.toggle('done', cb.checked);
      updateChecklistProgress();
    });

    // Sources search
    document.getElementById('sourcesSearch').addEventListener('input', (e) => {
      renderSources(e.target.value);
    });

    // Modals
    document.getElementById('openCompareDrawerBtn').addEventListener('click', openCompareModal);
    document.getElementById('closeCompareModalBtn').addEventListener('click', () => document.getElementById('compareModal').classList.add('hidden'));
    document.getElementById('clearCompareBtn').addEventListener('click', () => {
      state.compareIds = [];
      syncHeaderBadges();
      renderMatrixTable();
      renderShortlistCards();
      document.getElementById('compareModal').classList.add('hidden');
    });

    document.getElementById('favoritesToggleBtn').addEventListener('click', openFavoritesModal);
    document.getElementById('closeFavoritesModalBtn').addEventListener('click', () => document.getElementById('favoritesModal').classList.add('hidden'));

    ['compareModal', 'favoritesModal'].forEach((modalId) => {
      document.getElementById(modalId).addEventListener('click', (e) => {
        if (e.target.id === modalId) e.target.classList.add('hidden');
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.getElementById('compareModal').classList.add('hidden');
        document.getElementById('favoritesModal').classList.add('hidden');
      }
    });
  }

  /* ---------------- Init ---------------- */
  document.addEventListener('DOMContentLoaded', () => {
    initMap();
    renderPriceChart();
    renderMatrixTable();
    renderShortlistCards();
    renderReserveCard();
    renderRejected();
    initCalculator();
    renderDeadlines();
    renderChecklist();
    renderSources();
    syncHeaderBadges();
    bindGlobalEvents();
  });
})();
