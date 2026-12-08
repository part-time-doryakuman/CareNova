/* ══════════════════════════════════════════════
   CareNova — Full-Stack Client Script
   Connected to Node.js + SQLite REST API
   ══════════════════════════════════════════════ */
(function () {
  'use strict';

  const TAGS = {
    cardiology: { label: 'Cardiologist',      bg: '#fee2e2', fg: '#b91c1c' },
    skin:       { label: 'Dermatologist',     bg: '#dcfce7', fg: '#15803d' },
    general:    { label: 'General Physician', bg: '#dbeafe', fg: '#1d4ed8' },
    neuro:      { label: 'Neurologist',       bg: '#fef3c7', fg: '#92400e' },
    ortho:      { label: 'Orthopedist',       bg: '#ede9fe', fg: '#6d28d9' }
  };

  /* ── Helpers ── */
  const $  = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC[c]);
  const telHref = p => 'tel:' + String(p || '').replace(/[^\d+]/g, '');
  const dirHref = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

  function stars(rating) {
    const n = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
    return '★'.repeat(n) + '☆'.repeat(5 - n);
  }
  function fmtDist(km) {
    return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
  }
  function todayISO() {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  }
  function formatDate(iso) {
    if (!iso || !iso.includes('-')) return iso || '';
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, {
      weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
    });
  }
  function formatTime(hhmm) {
    if (!hhmm || !hhmm.includes(':')) return hhmm || '';
    const [h, m] = hhmm.split(':').map(Number);
    return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const validPhone = v => {
    const d = String(v || '').replace(/\D/g, '');
    return d.length >= 10 && d.length <= 13;
  };

  function setError(id, msg) {
    const input = document.getElementById(id);
    const err = document.getElementById(id + '-error');
    if (!input || !err) return;
    err.textContent = msg || '';
    if (msg) {
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', id + '-error');
    } else {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    }
  }
  function clearErrors(ids) { ids.forEach(id => setError(id, '')); }

  let toastTimer;
  function showToast(msg) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3600);
  }

  async function api(url, options = {}) {
    const opts = {
      credentials: 'same-origin',
      headers: { ...(options.headers || {}) },
      ...options
    };
    if (opts.body && typeof opts.body === 'object' && !(opts.body instanceof FormData)) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(opts.body);
    }
    const res = await fetch(url, opts);
    let data = {};
    try { data = await res.json(); } catch { data = {}; }
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.details = data.details || null;
      throw err;
    }
    return data;
  }

  function openDialog(dlg) {
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  }
  function closeDialog(dlg) {
    if (typeof dlg.close === 'function') dlg.close();
    else dlg.removeAttribute('open');
  }

  /* ── State ── */
  const state = {
    user: null,
    userLat: null,
    userLng: null,
    doctors: [],
    allDoctors: [],
    hospitals: [],
    appointments: [],
    apptFilter: 'active',
    doctorFilter: 'all',
    doctorQuery: '',
    doctorSort: '',
    videoOnly: false,
    hospitalQuery: '',
    ambulanceOnly: false
  };

  let doctorMap = null, hospitalMap = null;
  let doctorMarkers = [], hospitalMarkers = [];
  let userMarkers = { doctor: null, hospital: null };
  const hasLocation = () => state.userLat !== null && state.userLng !== null;

  /* ══════════════════════════════════════════════
     NAVIGATION
     ══════════════════════════════════════════════ */
  function initNav() {
    const toggle = $('#navToggle'), nav = $('#primaryNav');
    const setOpen = open => {
      nav.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    };
    toggle.addEventListener('click', () => setOpen(!nav.classList.contains('is-open')));
    nav.addEventListener('click', e => { if (e.target.closest('a')) setOpen(false); });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && nav.classList.contains('is-open')) {
        setOpen(false);
        toggle.focus();
      }
    });
    document.addEventListener('click', e => {
      if (nav.classList.contains('is-open') && !e.target.closest('#siteHeader')) setOpen(false);
    });
    window.matchMedia('(min-width: 1020px)').addEventListener('change', () => setOpen(false));

    const links = $$('a[href^="#"]', nav);
    const map = new Map(links.map(a => [a.getAttribute('href').slice(1), a]));
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(entries => {
        entries.forEach(en => {
          if (en.isIntersecting) {
            links.forEach(l => l.classList.remove('active'));
            const l = map.get(en.target.id);
            if (l) l.classList.add('active');
          }
        });
      }, { rootMargin: '-45% 0px -50% 0px' });
      map.forEach((_, id) => { const s = document.getElementById(id); if (s) io.observe(s); });
    }
  }

  /* ══════════════════════════════════════════════
     MAPS & LISTS (BACKEND DRIVEN)
     ══════════════════════════════════════════════ */
  const JAIPUR = [26.9124, 75.7873];

  function makePin(color) {
    return L.divIcon({
      className: '',
      html: `<div style="width:18px;height:18px;border-radius:50%;background:${color};border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);"></div>`,
      iconSize: [18, 18], iconAnchor: [9, 9], popupAnchor: [0, -12]
    });
  }
  function youPin() {
    return L.divIcon({
      className: '',
      html: '<div style="width:18px;height:18px;border-radius:50%;background:#0b6fa8;border:3px solid #fff;box-shadow:0 0 0 8px rgba(11,111,168,.2);"></div>',
      iconSize: [18, 18], iconAnchor: [9, 9]
    });
  }

  function createMap(id) {
    const el = document.getElementById(id);
    const map = L.map(id, {
      zoomControl: true,
      scrollWheelZoom: false,
      dragging: !L.Browser.mobile,
      tap: false
    }).setView(JAIPUR, 12);

    map.on('focus click', () => map.scrollWheelZoom.enable());
    map.on('blur', () => map.scrollWheelZoom.disable());

    const layer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
      maxZoom: 19
    }).addTo(map);

    let tileErrors = 0, tilesOk = false, noticed = false;
    layer.on('tileload', () => { tilesOk = true; });
    layer.on('tileerror', () => {
      tileErrors++;
      if (!tilesOk && tileErrors >= 4 && !noticed) {
        noticed = true;
        el.classList.add('no-tiles');
        const note = document.createElement('div');
        note.className = 'map-notice';
        note.textContent = 'Map tiles could not be loaded. Markers and the list still work.';
        el.appendChild(note);
      }
    });
    return map;
  }

  function popupHTML(p, extra) {
    return `<div class="popup-card">
      <b>${esc(p.name)}</b><br>
      <span>${esc(p.address)}</span><br>
      <span><a href="${telHref(p.phone)}">${esc(p.phone)}</a></span><br>
      ${extra ? `<span>${esc(extra)}</span><br>` : ''}
      <div class="popup-actions">
        <a href="${dirHref(p.lat, p.lng)}" target="_blank" rel="noopener" style="background:#15803d">Directions</a>
        ${p.website ? `<a href="${esc(p.website)}" target="_blank" rel="noopener" style="background:#6d28d9">Website</a>` : ''}
      </div>
    </div>`;
  }

  function tagFor(d) {
    const t = TAGS[d.specialty] || TAGS.general;
    return { label: d.tagLabel || t.label, bg: t.bg, fg: t.fg };
  }

  async function fetchDoctors({ fit = false } = {}) {
    const params = new URLSearchParams();
    if (state.doctorFilter && state.doctorFilter !== 'all') params.set('specialty', state.doctorFilter);
    if (state.doctorQuery.trim()) params.set('q', state.doctorQuery.trim());
    if (state.videoOnly) params.set('videoOnly', '1');
    if (state.doctorSort) params.set('sort', state.doctorSort);
    if (hasLocation()) {
      params.set('lat', String(state.userLat));
      params.set('lng', String(state.userLng));
    }

    const data = await api('/api/doctors?' + params.toString());
    state.doctors = data.doctors || [];
    if (!state.allDoctors.length && !params.toString()) {
      state.allDoctors = state.doctors;
      populateDoctorSelect();
    }
    renderDoctors();
    if (fit) fitDoctors();
  }

  function renderDoctors() {
    const listEl = $('#doctorList');
    doctorMarkers.forEach(m => m.remove());
    doctorMarkers = [];
    listEl.innerHTML = '';

    if (!state.doctors.length) {
      listEl.innerHTML = '<div class="map-status">No doctors match your filters. Try another specialty or keyword.</div>';
      return;
    }

    state.doctors.forEach((d, i) => {
      if (doctorMap) {
        const marker = L.marker([d.lat, d.lng], { icon: makePin('#0a7c86'), title: d.name, keyboard: true }).addTo(doctorMap);
        marker.bindPopup(popupHTML(d, `Fee: ₹${d.fee} · ${d.timings}`));
        doctorMarkers.push(marker);
      }
      const tag = tagFor(d);
      const card = document.createElement('article');
      card.className = 'place-item';
      card.dataset.index = i;
      card.innerHTML = `
        ${d.distanceKm != null ? `<div class="dist-badge">${fmtDist(d.distanceKm)}</div>` : ''}
        <h4>${esc(d.name)}</h4>
        <div class="place-badges">
          <span class="specialty-tag" style="background:${tag.bg};color:${tag.fg};">${esc(tag.label)}</span>
          ${d.videoAvailable ? '<span class="specialty-tag pill-video">Video Consult</span>' : ''}
        </div>
        <div class="rating" aria-label="Rated ${d.rating} out of 5">${stars(d.rating)}<span>${d.rating}/5 (${d.reviewCount} reviews)</span></div>
        <div class="meta">${esc(d.qualifications)} · ${d.experienceYears} yrs exp · <b>₹${d.fee}</b></div>
        <div class="meta">${esc(d.address)}</div>
        <div class="meta"><a href="${telHref(d.phone)}">${esc(d.phone)}</a></div>
        <div class="action-row">
          <button type="button" class="btn-dir blue" data-action="focus">On map</button>
          <button type="button" class="btn-dir slate" data-action="details">Details &amp; Reviews</button>
          <a class="btn-dir green" href="${dirHref(d.lat, d.lng)}" target="_blank" rel="noopener">Directions</a>
          <a class="btn-dir orange" href="${telHref(d.phone)}">Call</a>
          <button type="button" class="btn-dir teal" data-action="book">Book</button>
        </div>`;
      listEl.appendChild(card);
    });
  }

  async function fetchHospitals() {
    const params = new URLSearchParams();
    if (state.hospitalQuery.trim()) params.set('q', state.hospitalQuery.trim());
    if (state.ambulanceOnly) params.set('ambulanceOnly', '1');
    if (hasLocation()) {
      params.set('lat', String(state.userLat));
      params.set('lng', String(state.userLng));
    }
    const data = await api('/api/hospitals?' + params.toString());
    state.hospitals = data.hospitals || [];
    renderHospitals();
  }

  function renderHospitals() {
    const listEl = $('#hospitalList');
    hospitalMarkers.forEach(m => m.remove());
    hospitalMarkers = [];
    listEl.innerHTML = '';

    if (!state.hospitals.length) {
      listEl.innerHTML = '<div class="map-status">No hospitals match your search criteria.</div>';
      return;
    }

    state.hospitals.forEach((h, i) => {
      if (hospitalMap) {
        const marker = L.marker([h.lat, h.lng], { icon: makePin('#d6303b'), title: h.name, keyboard: true }).addTo(hospitalMap);
        marker.bindPopup(popupHTML(h, `${h.beds} (${h.icuBeds} ICU) · ${h.type}`));
        hospitalMarkers.push(marker);
      }
      const card = document.createElement('article');
      card.className = 'place-item';
      card.dataset.index = i;
      card.innerHTML = `
        ${h.distanceKm != null ? `<div class="dist-badge">${fmtDist(h.distanceKm)}</div>` : ''}
        <h4>${esc(h.name)}</h4>
        <div class="place-badges">
          <span class="specialty-tag" style="background:#fee2e2;color:#b91c1c;">${esc(h.type)}</span>
          ${h.emergency24x7 ? '<span class="specialty-tag pill-er">24x7 ER</span>' : ''}
          ${h.ambulanceAvailable ? '<span class="specialty-tag pill-amb">Ambulance</span>' : ''}
        </div>
        <div class="rating" aria-label="Rated ${h.rating} out of 5">${stars(h.rating)}<span>${h.rating}/5</span></div>
        <div class="meta">${esc(h.address)}</div>
        <div class="meta">${esc(h.beds)} · ${h.icuBeds} ICU beds · ER: <a href="${telHref(h.emergencyPhone)}">${esc(h.emergencyPhone)}</a></div>
        <div class="meta">Specialties: ${esc((h.specialties || []).slice(0, 3).join(', '))}</div>
        <div class="action-row">
          <button type="button" class="btn-dir blue" data-action="focus">On map</button>
          <a class="btn-dir green" href="${dirHref(h.lat, h.lng)}" target="_blank" rel="noopener">Directions</a>
          <a class="btn-dir orange" href="${telHref(h.phone)}">Call</a>
          ${h.website ? `<a class="btn-dir purple" href="${esc(h.website)}" target="_blank" rel="noopener">Website</a>` : ''}
        </div>`;
      listEl.appendChild(card);
    });
  }

  function focusMarker(map, marker, mapId) {
    if (!map || !marker) return;
    map.setView(marker.getLatLng(), 16);
    marker.openPopup();
    const el = document.getElementById(mapId);
    if (el && window.matchMedia('(max-width: 999px)').matches) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function fitDoctors() {
    if (doctorMap && doctorMarkers.length) {
      const group = L.featureGroup(doctorMarkers);
      doctorMap.fitBounds(group.getBounds().pad(0.2), { maxZoom: 14 });
    }
  }

  function updateMapsLinks() {
    $$('[data-maps-search]').forEach(a => {
      const q = a.dataset.mapsSearch === 'doctor' ? 'doctors+clinic+Jaipur' : 'hospital+Jaipur';
      const at = hasLocation() ? `@${state.userLat},${state.userLng},14z` : '@26.9124,75.7873,13z';
      a.href = `https://www.google.com/maps/search/${q}/${at}`;
    });
  }

  function locateAndShow(type) {
    if (!navigator.geolocation) { showToast('Location is not supported on this device.'); return; }
    showToast('Getting your location…');
    navigator.geolocation.getCurrentPosition(async pos => {
      state.userLat = pos.coords.latitude;
      state.userLng = pos.coords.longitude;
      updateMapsLinks();
      const map = type === 'doctor' ? doctorMap : hospitalMap;
      if (map) {
        map.setView([state.userLat, state.userLng], 13);
        if (userMarkers[type]) userMarkers[type].remove();
        userMarkers[type] = L.marker([state.userLat, state.userLng], { icon: youPin(), zIndexOffset: 2000 })
          .addTo(map).bindPopup('<b>You are here</b>').openPopup();
      }
      if (type === 'doctor') {
        state.doctorSort = 'distance';
        $('#doctorSort').value = 'distance';
        await fetchDoctors();
        showToast('Doctors sorted by distance.');
      } else {
        await fetchHospitals();
        showToast('Hospitals sorted by distance.');
      }
    }, err => {
      showToast(err && err.code === 1
        ? 'Location blocked. Allow location access in your browser to use this.'
        : 'Could not get your location. Please try again.');
    }, { timeout: 10000, maximumAge: 60000 });
  }

  function initLists() {
    $('#doctorList').addEventListener('click', e => {
      const card = e.target.closest('.place-item');
      if (!card) return;
      const i = Number(card.dataset.index);
      const doctor = state.doctors[i];
      if (!doctor) return;
      const btn = e.target.closest('button[data-action]');
      if (btn) {
        if (btn.dataset.action === 'book') { selectDoctor(doctor.id, doctor.name); return; }
        if (btn.dataset.action === 'details') { openDoctorModal(doctor.id); return; }
      }
      if (e.target.closest('a')) return;
      focusMarker(doctorMap, doctorMarkers[i], 'doctorMap');
    });

    $('#hospitalList').addEventListener('click', e => {
      const card = e.target.closest('.place-item');
      if (!card || e.target.closest('a')) return;
      focusMarker(hospitalMap, hospitalMarkers[Number(card.dataset.index)], 'hospitalMap');
    });

    $('#doctorTabs').addEventListener('click', e => {
      const btn = e.target.closest('.ftab');
      if (!btn) return;
      if (btn.id === 'videoFilterBtn') {
        state.videoOnly = !state.videoOnly;
        btn.setAttribute('aria-pressed', String(state.videoOnly));
        fetchDoctors({ fit: true });
        return;
      }
      $$('[data-filter]', $('#doctorTabs')).forEach(b => {
        b.classList.remove('active');
        b.setAttribute('aria-pressed', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-pressed', 'true');
      state.doctorFilter = btn.dataset.filter;
      fetchDoctors({ fit: true });
    });

    let docSearchTimer;
    $('#doctorSearch').addEventListener('input', e => {
      clearTimeout(docSearchTimer);
      docSearchTimer = setTimeout(() => {
        state.doctorQuery = e.target.value;
        fetchDoctors({ fit: true });
      }, 180);
    });

    $('#doctorSort').addEventListener('change', e => {
      state.doctorSort = e.target.value;
      if (state.doctorSort === 'distance' && !hasLocation()) {
        locateAndShow('doctor');
        return;
      }
      fetchDoctors();
    });

    let hospSearchTimer;
    $('#hospitalSearch').addEventListener('input', e => {
      clearTimeout(hospSearchTimer);
      hospSearchTimer = setTimeout(() => {
        state.hospitalQuery = e.target.value;
        fetchHospitals();
      }, 180);
    });

    $('#ambulanceFilterBtn').addEventListener('click', e => {
      state.ambulanceOnly = !state.ambulanceOnly;
      e.currentTarget.setAttribute('aria-pressed', String(state.ambulanceOnly));
      fetchHospitals();
    });

    $$('[data-locate]').forEach(b => b.addEventListener('click', () => locateAndShow(b.dataset.locate)));
  }

  function initMaps() {
    if (typeof L === 'undefined') {
      ['doctorMap', 'hospitalMap'].forEach(id => {
        $('#' + id).innerHTML = '<div class="map-status" style="margin:16px">The map could not be loaded. The lists below still work via the backend.</div>';
      });
      return;
    }
    doctorMap = createMap('doctorMap');
    hospitalMap = createMap('hospitalMap');

    let rt;
    window.addEventListener('resize', () => {
      clearTimeout(rt);
      rt = setTimeout(() => {
        doctorMap.invalidateSize();
        hospitalMap.invalidateSize();
      }, 150);
    });
  }

  /* ══════════════════════════════════════════════
     DOCTOR DETAILS & REVIEWS MODAL
     ══════════════════════════════════════════════ */
  async function openDoctorModal(doctorId) {
    const dlg = $('#doctorModal');
    const body = $('#doctorModalBody');
    body.innerHTML = '<p class="muted">Loading doctor profile…</p>';
    openDialog(dlg);

    try {
      const { doctor: d, reviews } = await api(`/api/doctors/${encodeURIComponent(doctorId)}`);
      const tag = tagFor(d);
      body.innerHTML = `
        <div class="doc-profile-head">
          <span class="specialty-tag" style="background:${tag.bg};color:${tag.fg};align-self:flex-start;">${esc(tag.label)}</span>
          <h2 id="doctorModalTitle">${esc(d.name)}</h2>
          <p class="muted small">${esc(d.qualifications)} · ${d.experienceYears} years experience</p>
          <div class="rating">${stars(d.rating)} <span>${d.rating}/5 (${d.reviewCount} reviews)</span></div>
        </div>
        <p>${esc(d.bio)}</p>
        <div class="doc-kv">
          <div><b>Consultation Fee</b><br>₹${d.fee}</div>
          <div><b>Clinic Timings</b><br>${esc(d.timings)}</div>
          <div><b>Video Consult</b><br>${d.videoAvailable ? 'Available' : 'In-clinic only'}</div>
          <div><b>Phone</b><br><a href="${telHref(d.phone)}">${esc(d.phone)}</a></div>
        </div>
        <p class="meta"><b>Address:</b> ${esc(d.address)}</p>
        <div class="action-row">
          <button type="button" class="btn btn-primary btn-sm" id="modalBookDocBtn">Book Appointment</button>
          <a class="btn btn-outline btn-sm" href="${dirHref(d.lat, d.lng)}" target="_blank" rel="noopener">Directions</a>
          ${d.website ? `<a class="btn btn-outline btn-sm" href="${esc(d.website)}" target="_blank" rel="noopener">Website</a>` : ''}
        </div>
        <hr style="border:0;border-top:1px solid var(--line);margin:4px 0;">
        <h3>Patient Reviews</h3>
        <ul class="review-list" id="docReviewList">
          ${reviews.length ? reviews.map(r => `
            <li class="review-card">
              <div class="review-head"><span>${esc(r.authorName)}</span><span style="color:#c27a00">${stars(r.rating)}</span></div>
              <p>${esc(r.comment)}</p>
            </li>`).join('') : '<li class="muted small">No reviews yet. Be the first to review!</li>'}
        </ul>
        <form id="addReviewForm" class="toolkit-form" style="margin-top:8px;">
          <h4>Write a review</h4>
          <div class="form-row-2">
            <div class="field">
              <label for="revAuthor">Your name</label>
              <input type="text" id="revAuthor" value="${esc(state.user?.name || '')}" placeholder="Your name" ${state.user ? 'readonly' : ''} required>
            </div>
            <div class="field">
              <label for="revRating">Rating</label>
              <select id="revRating">
                <option value="5">5 ★ Excellent</option>
                <option value="4">4 ★ Good</option>
                <option value="3">3 ★ Average</option>
                <option value="2">2 ★ Fair</option>
                <option value="1">1 ★ Poor</option>
              </select>
            </div>
          </div>
          <div class="field">
            <label for="revComment">Comment</label>
            <input type="text" id="revComment" maxlength="400" placeholder="Share your consultation experience" required>
          </div>
          <button type="submit" class="btn btn-outline btn-sm">Submit Review</button>
        </form>
      `;

      $('#modalBookDocBtn', body).addEventListener('click', () => {
        closeDialog(dlg);
        selectDoctor(d.id, d.name);
      });

      $('#addReviewForm', body).addEventListener('submit', async e => {
        e.preventDefault();
        try {
          const authorName = $('#revAuthor', body).value.trim();
          const rating = Number($('#revRating', body).value);
          const comment = $('#revComment', body).value.trim();
          await api(`/api/doctors/${encodeURIComponent(d.id)}/reviews`, {
            method: 'POST',
            body: { authorName, rating, comment }
          });
          showToast('Review submitted!');
          await fetchDoctors();
          await openDoctorModal(d.id);
        } catch (err) {
          showToast(err.message);
        }
      });
    } catch (err) {
      body.innerHTML = `<p class="muted">${esc(err.message)}</p>`;
    }
  }

  /* ══════════════════════════════════════════════
     AUTHENTICATION & PROFILE
     ══════════════════════════════════════════════ */
  function refreshAuthUI() {
    const btn = $('#loginBtn');
    const u = state.user;
    btn.textContent = u ? 'Hi, ' + u.name.split(' ')[0] : 'Login';
    btn.title = u ? `${u.name} (${u.email})` : 'Log in or register';
    if (u) {
      if (!$('#patientName').value) $('#patientName').value = u.name || '';
      if (!$('#patientPhone').value) $('#patientPhone').value = u.phone || '';
      if (!$('#sosName').value) $('#sosName').value = u.name || '';
      if (!$('#sosPhone').value) $('#sosPhone').value = u.phone || '';
      if (!$('#contactName').value) $('#contactName').value = u.name || '';
      if (!$('#contactEmail').value) $('#contactEmail').value = u.email || '';
      if (!$('#contactPhone').value) $('#contactPhone').value = u.phone || '';
    }
  }

  async function syncUserBoundData() {
    await Promise.all([
      loadAppointments(),
      loadSymptomHistory(),
      loadVitals(),
      loadReminders()
    ]);
  }

  function initAuth() {
    const dlg = $('#loginModal');
    const authSec = $('#authSection');
    const loginForm = $('#loginForm');
    const regForm = $('#registerForm');
    const profForm = $('#profileForm');

    function setAuthTab(mode) {
      const isLogin = mode === 'login';
      $('#tabLogin').classList.toggle('active', isLogin);
      $('#tabLogin').setAttribute('aria-selected', String(isLogin));
      $('#tabRegister').classList.toggle('active', !isLogin);
      $('#tabRegister').setAttribute('aria-selected', String(!isLogin));
      loginForm.hidden = !isLogin;
      regForm.hidden = isLogin;
      $('#loginBannerError').textContent = '';
      $('#registerBannerError').textContent = '';
    }

    function openAuthModal() {
      const u = state.user;
      if (u) {
        authSec.hidden = true;
        profForm.hidden = false;
        $('#loginTitle').textContent = 'Your CareNova Profile';
        $('#loginSub').textContent = `${u.email} · Manage your health profile.`;
        $('#profName').value = u.name || '';
        $('#profPhone').value = u.phone || '';
        $('#profAge').value = u.age ?? '';
        $('#profBloodGroup').value = u.bloodGroup || '';
        $('#profEmergency').value = u.emergencyContact || '';
        $('#profAllergies').value = u.allergies || '';
      } else {
        authSec.hidden = false;
        profForm.hidden = true;
        $('#loginTitle').textContent = 'Welcome to CareNova';
        $('#loginSub').textContent = 'Sign in or create an account to sync appointments, vitals, and reminders.';
        setAuthTab('login');
      }
      clearErrors(['loginEmail', 'loginPassword', 'regName', 'regEmail', 'regPhone', 'regPassword', 'profName', 'profPhone']);
      openDialog(dlg);
    }

    $('#loginBtn').addEventListener('click', openAuthModal);
    $('#loginClose').addEventListener('click', () => closeDialog(dlg));
    dlg.addEventListener('click', e => { if (e.target === dlg) closeDialog(dlg); });

    $('#tabLogin').addEventListener('click', () => setAuthTab('login'));
    $('#tabRegister').addEventListener('click', () => setAuthTab('register'));

    $('#demoLoginBtn').addEventListener('click', async () => {
      try {
        const res = await api('/api/auth/login', {
          method: 'POST',
          body: { email: 'aarav@carenova.in', password: 'CareNova123!' }
        });
        state.user = res.user;
        refreshAuthUI();
        closeDialog(dlg);
        showToast(`Welcome back, ${res.user.name.split(' ')[0]}!`);
        await syncUserBoundData();
      } catch (err) {
        $('#loginBannerError').textContent = err.message;
      }
    });

    loginForm.addEventListener('submit', async e => {
      e.preventDefault();
      $('#loginBannerError').textContent = '';
      const email = $('#loginEmail').value.trim();
      const password = $('#loginPassword').value;
      setError('loginEmail', !EMAIL_RE.test(email) ? 'Enter a valid email.' : '');
      setError('loginPassword', !password ? 'Enter your password.' : '');
      if (!EMAIL_RE.test(email) || !password) return;

      try {
        const res = await api('/api/auth/login', { method: 'POST', body: { email, password } });
        state.user = res.user;
        refreshAuthUI();
        closeDialog(dlg);
        showToast(`Welcome back, ${res.user.name.split(' ')[0]}!`);
        await syncUserBoundData();
      } catch (err) {
        $('#loginBannerError').textContent = err.message;
      }
    });

    regForm.addEventListener('submit', async e => {
      e.preventDefault();
      $('#registerBannerError').textContent = '';
      const name = $('#regName').value.trim();
      const email = $('#regEmail').value.trim();
      const phone = $('#regPhone').value.trim();
      const bloodGroup = $('#regBloodGroup').value;
      const password = $('#regPassword').value;

      let ok = true;
      setError('regName', name.length < 2 ? 'Enter your full name.' : ''); ok = ok && name.length >= 2;
      setError('regEmail', !EMAIL_RE.test(email) ? 'Enter a valid email.' : ''); ok = ok && EMAIL_RE.test(email);
      setError('regPhone', !validPhone(phone) ? 'Enter a valid 10-digit phone.' : ''); ok = ok && validPhone(phone);
      setError('regPassword', password.length < 6 ? 'Minimum 6 characters.' : ''); ok = ok && password.length >= 6;
      if (!ok) return;

      try {
        const res = await api('/api/auth/register', {
          method: 'POST',
          body: { name, email, phone, bloodGroup, password }
        });
        state.user = res.user;
        refreshAuthUI();
        closeDialog(dlg);
        showToast(`Account created! Welcome, ${res.user.name.split(' ')[0]}.`);
        await syncUserBoundData();
      } catch (err) {
        $('#registerBannerError').textContent = err.message;
      }
    });

    profForm.addEventListener('submit', async e => {
      e.preventDefault();
      const name = $('#profName').value.trim();
      const phone = $('#profPhone').value.trim();
      const age = $('#profAge').value.trim();
      const bloodGroup = $('#profBloodGroup').value;
      const emergencyContact = $('#profEmergency').value.trim();
      const allergies = $('#profAllergies').value.trim();

      setError('profName', name.length < 2 ? 'Enter your full name.' : '');
      setError('profPhone', !validPhone(phone) ? 'Enter a valid 10-digit phone.' : '');
      if (name.length < 2 || !validPhone(phone)) return;

      try {
        const res = await api('/api/auth/me', {
          method: 'PATCH',
          body: { name, phone, age: age ? Number(age) : null, bloodGroup, emergencyContact, allergies }
        });
        state.user = res.user;
        refreshAuthUI();
        closeDialog(dlg);
        showToast('Profile saved.');
      } catch (err) {
        showToast(err.message);
      }
    });

    $('#logoutBtn').addEventListener('click', async () => {
      await api('/api/auth/logout', { method: 'POST' });
      state.user = null;
      refreshAuthUI();
      closeDialog(dlg);
      showToast('Logged out.');
      await syncUserBoundData();
    });
  }

  /* ══════════════════════════════════════════════
     SMART SYMPTOM CHECKER (BACKEND ENGINE)
     ══════════════════════════════════════════════ */
  function renderSymptomResult(data) {
    const out = $('#result');
    const matches = data.matches || [];
    const redFlagHtml = (data.redFlags || []).length
      ? `<div class="urgency-note">
           <div><strong>Emergency Red-Flag Alert:</strong> ${esc(data.redFlags[0])}</div>
           <button type="button" class="btn btn-danger btn-sm" id="resultSosBtn">Open Emergency SOS / Call 112</button>
         </div>`
      : '';

    if (!matches.length) {
      out.innerHTML = `
        ${redFlagHtml}
        <div class="result-item">
          <h4>No specific match found</h4>
          <p class="result-meta">We could not pinpoint an exact match for "${esc(data.query)}". Consult a general physician for an in-person evaluation.</p>
          <button type="button" class="btn btn-outline btn-sm" data-find="general">Find general physicians</button>
        </div>
        <p class="result-disclaimer">${esc(data.disclaimer)}</p>`;
      return;
    }

    out.innerHTML = redFlagHtml + matches.map(m => `
      <div class="result-item">
        <span class="badge ${esc(m.severity)}">${esc(m.severityLabel)}</span>
        <h4>${esc(m.title)}</h4>
        <p class="result-meta"><b>Recommended specialist:</b> ${esc(m.doctor)}</p>
        <p class="result-meta">${esc(m.advice)}</p>
        ${m.tests && m.tests.length ? `
          <div class="result-meta"><b>Suggested tests:</b></div>
          <div class="sub-tags">${m.tests.map(t => `<span class="sub-tag">${esc(t)}</span>`).join('')}</div>` : ''}
        ${m.selfCare && m.selfCare.length ? `
          <div class="result-meta"><b>Self-care:</b></div>
          <ul class="selfcare-list">${m.selfCare.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
        ${m.urgent ? `<div class="urgency-note">${esc(m.urgent)}</div>` : ''}
        <button type="button" class="btn btn-outline btn-sm" data-find="${esc(m.filter)}">Find ${esc(m.doctor.toLowerCase())}s near you</button>
      </div>`).join('') +
      `<p class="result-disclaimer">${esc(data.disclaimer)}</p>`;
  }

  async function loadSymptomHistory() {
    try {
      const { history } = await api('/api/symptoms/history');
      const box = $('#symptomHistoryBox');
      const list = $('#symptomHistoryList');
      if (!history.length) {
        box.hidden = true;
        list.innerHTML = '';
        return;
      }
      box.hidden = false;
      list.innerHTML = history.slice(0, 5).map(h => `
        <li class="history-item">
          <button type="button" class="hist-rerun" data-symptoms="${esc(h.symptoms)}">
            ${esc(h.symptoms)} <span class="muted small">(${esc(h.urgency)})</span>
          </button>
          <button type="button" class="hist-del" data-del-sym="${esc(h.id)}" aria-label="Delete symptom record">&times;</button>
        </li>`).join('');
    } catch { /* ignore */ }
  }

  function initSymptoms() {
    const input = $('#symptomInput');
    const chips = $$('.chip', $('#symptomChips'));

    const syncChips = () => {
      const t = input.value.toLowerCase();
      chips.forEach(c => c.setAttribute('aria-pressed', String(t.includes(c.dataset.symptom))));
    };
    chips.forEach(c => c.setAttribute('aria-pressed', 'false'));

    $('#symptomChips').addEventListener('click', e => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      const s = chip.dataset.symptom;
      let parts = input.value.split(',').map(x => x.trim()).filter(Boolean);
      const idx = parts.findIndex(p => p.toLowerCase() === s);
      if (idx >= 0) parts.splice(idx, 1); else parts.push(s);
      input.value = parts.join(', ');
      syncChips();
    });
    input.addEventListener('input', syncChips);

    $('#symptomForm').addEventListener('submit', async e => {
      e.preventDefault();
      const symptoms = input.value.trim();
      if (!symptoms) {
        $('#result').innerHTML = '<p class="muted">Please enter or tap at least one symptom.</p>';
        input.focus();
        return;
      }
      const btn = $('#symptomSubmitBtn');
      btn.disabled = true;
      try {
        const durationDays = $('#symptomDuration').value.trim();
        const severitySelf = $('#symptomSeverity').value;
        const res = await api('/api/symptoms/analyze', {
          method: 'POST',
          body: {
            symptoms,
            durationDays: durationDays ? Number(durationDays) : null,
            severitySelf
          }
        });
        renderSymptomResult(res);
        await loadSymptomHistory();
        if (window.matchMedia('(max-width: 859px)').matches) {
          $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    $('#symptomHistoryList').addEventListener('click', async e => {
      const del = e.target.closest('[data-del-sym]');
      if (del) {
        await api(`/api/symptoms/history/${encodeURIComponent(del.dataset.delSym)}`, { method: 'DELETE' });
        await loadSymptomHistory();
        return;
      }
      const rerun = e.target.closest('[data-symptoms]');
      if (rerun) {
        input.value = rerun.dataset.symptoms;
        syncChips();
        $('#symptomForm').requestSubmit();
      }
    });

    $('#result').addEventListener('click', e => {
      if (e.target.closest('#resultSosBtn')) {
        openSosModal();
        return;
      }
      const btn = e.target.closest('[data-find]');
      if (!btn) return;
      const f = btn.dataset.find;
      $$('[data-filter]', $('#doctorTabs')).forEach(b => {
        const on = b.dataset.filter === f;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
      });
      $('#doctorSearch').value = '';
      state.doctorQuery = '';
      state.doctorFilter = f;
      fetchDoctors({ fit: true });
      $('#nearby-doctors').scrollIntoView({ behavior: 'smooth' });
    });
  }

  /* ══════════════════════════════════════════════
     APPOINTMENTS & LIVE SLOT PICKER
     ══════════════════════════════════════════════ */
  function populateDoctorSelect() {
    const sel = $('#doctorSelect');
    const current = sel.value;
    sel.innerHTML = '<option value="">Select a doctor</option>';
    state.allDoctors.forEach(d => {
      const o = document.createElement('option');
      o.value = d.id;
      o.textContent = `${d.name} (${d.tagLabel} · ₹${d.fee})`;
      sel.appendChild(o);
    });
    if (current) sel.value = current;
  }

  function selectDoctor(doctorId, doctorName) {
    $('#doctorSelect').value = doctorId;
    setError('doctorSelect', '');
    syncVisitTypeAvailability();
    loadDoctorSlots();
    $('#appointment').scrollIntoView({ behavior: 'smooth' });
    showToast('Doctor selected: ' + doctorName);
  }

  function syncVisitTypeAvailability() {
    const docId = $('#doctorSelect').value;
    const doc = state.allDoctors.find(d => d.id === docId);
    const visitSel = $('#visitTypeSelect');
    const videoOpt = visitSel.querySelector('option[value="video"]');
    if (doc && !doc.videoAvailable) {
      videoOpt.disabled = true;
      visitSel.value = 'in-person';
    } else {
      videoOpt.disabled = false;
    }
  }

  async function loadDoctorSlots(containerId = 'slotPicker', doctorIdArg = null, dateArg = null, timeInputId = 'appointmentTime') {
    const doctorId = doctorIdArg ?? $('#doctorSelect').value;
    const date = dateArg ?? $('#appointmentDate').value;
    const box = document.getElementById(containerId);
    const timeEl = document.getElementById(timeInputId);
    if (!box) return;

    if (!doctorId || !date) {
      box.innerHTML = '<span class="muted small">Choose a doctor and date to view open slots.</span>';
      return;
    }

    box.innerHTML = '<span class="muted small">Checking live slots…</span>';
    try {
      const data = await api(`/api/doctors/${encodeURIComponent(doctorId)}/slots?date=${encodeURIComponent(date)}`);
      const slots = data.slots || [];
      if (!slots.length) {
        box.innerHTML = '<span class="muted small">No predefined slots; choose a custom time below.</span>';
        return;
      }
      box.innerHTML = slots.map(s => {
        const selected = timeEl && timeEl.value === s.time ? ' selected' : '';
        const label = formatTime(s.time) + (s.isBooked ? ' (Booked)' : '');
        return `<button type="button" class="slot-pill${selected}" data-slot="${esc(s.time)}" ${s.available ? '' : 'disabled'}>${esc(label)}</button>`;
      }).join('');
    } catch {
      box.innerHTML = '<span class="muted small">Could not load slots. You can still enter a time below.</span>';
    }
  }

  async function loadAppointments() {
    try {
      const { appointments } = await api('/api/appointments');
      state.appointments = appointments || [];
      renderAppointments();
    } catch { /* ignore */ }
  }

  function renderAppointments() {
    const list = $('#appointmentList');
    const filtered = state.apptFilter === 'active'
      ? state.appointments.filter(a => a.status !== 'cancelled')
      : state.appointments;

    if (!filtered.length) {
      list.innerHTML = '<li class="appt-empty">No appointments in this view. Book your first slot using the form.</li>';
      return;
    }

    list.innerHTML = filtered.map(a => `
      <li class="appt-item">
        <div class="appt-top">
          <div>
            <strong>${esc(a.doctor)}</strong>
            <span>${esc(formatDate(a.date))} · ${esc(formatTime(a.time))} · ${a.visitType === 'video' ? 'Video Consult' : 'In-Clinic'}</span><br>
            <span>${esc(a.patient)} · ₹${esc(a.fee)}</span>
            ${a.reason ? `<br><span>Note: ${esc(a.reason)}</span>` : ''}
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
            <span class="appt-code">${esc(a.bookingCode)}</span>
            <span class="appt-status ${esc(a.status)}">${esc(a.status)}</span>
          </div>
        </div>
        <div class="appt-actions">
          <button type="button" class="appt-btn" data-pass="${esc(a.id)}">Pass / Receipt</button>
          ${a.status !== 'cancelled' ? `<button type="button" class="appt-btn" data-resched="${esc(a.id)}">Reschedule</button>` : ''}
          ${a.status !== 'cancelled'
            ? `<button type="button" class="appt-btn appt-cancel" data-cancel="${esc(a.id)}">Cancel</button>`
            : `<button type="button" class="appt-btn appt-cancel" data-remove="${esc(a.id)}">Remove</button>`}
        </div>
      </li>`).join('');
  }

  function openPassModal(appt) {
    const dlg = $('#apptModal');
    const body = $('#apptModalBody');
    body.innerHTML = `
      <h2 id="apptModalTitle">Appointment Pass</h2>
      <div class="pass-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="appt-code" style="font-size:0.95rem;">${esc(appt.bookingCode)}</span>
          <span class="appt-status ${esc(appt.status)}">${esc(appt.status)}</span>
        </div>
        <h3 style="font-size:1.1rem;">${esc(appt.doctor)}</h3>
        <div class="pass-grid">
          <div><span class="muted small">Patient</span><br><strong>${esc(appt.patient)}</strong></div>
          <div><span class="muted small">Phone</span><br><strong>${esc(appt.phone)}</strong></div>
          <div><span class="muted small">Date</span><br><strong>${esc(formatDate(appt.date))}</strong></div>
          <div><span class="muted small">Time</span><br><strong>${esc(formatTime(appt.time))}</strong></div>
          <div><span class="muted small">Visit Type</span><br><strong>${appt.visitType === 'video' ? 'Video Consultation' : 'In-Clinic Visit'}</strong></div>
          <div><span class="muted small">Consultation Fee</span><br><strong>₹${esc(appt.fee)}</strong></div>
        </div>
        ${appt.doctorAddress ? `<p class="small"><b>Clinic Address:</b> ${esc(appt.doctorAddress)}</p>` : ''}
        ${appt.reason ? `<p class="small"><b>Reason:</b> ${esc(appt.reason)}</p>` : ''}
      </div>
      <div class="action-row no-print">
        <button type="button" class="btn btn-primary btn-sm" id="printPassBtn">Print / Save PDF</button>
      </div>
    `;
    $('#printPassBtn', body).addEventListener('click', () => window.print());
    openDialog(dlg);
  }

  function openRescheduleModal(appt) {
    const dlg = $('#apptModal');
    const body = $('#apptModalBody');
    body.innerHTML = `
      <h2 id="apptModalTitle">Reschedule Appointment</h2>
      <p class="modal-sub">${esc(appt.doctor)} (${esc(appt.bookingCode)})</p>
      <form id="reschedForm" class="toolkit-form">
        <div class="field">
          <label for="reschedDate">New Date</label>
          <input type="date" id="reschedDate" min="${todayISO()}" value="${esc(appt.date)}" required>
        </div>
        <div class="field">
          <label for="reschedTime">New Time Slot</label>
          <div class="slot-grid" id="reschedSlots"></div>
          <input type="time" id="reschedTime" value="${esc(appt.time)}" required>
        </div>
        <button type="submit" class="btn btn-primary btn-block">Update Appointment</button>
      </form>
    `;
    openDialog(dlg);

    loadDoctorSlots('reschedSlots', appt.doctorId, appt.date, 'reschedTime');
    $('#reschedDate', body).addEventListener('change', e => {
      loadDoctorSlots('reschedSlots', appt.doctorId, e.target.value, 'reschedTime');
    });
    $('#reschedSlots', body).addEventListener('click', e => {
      const btn = e.target.closest('.slot-pill[data-slot]');
      if (!btn || btn.disabled) return;
      $('#reschedTime', body).value = btn.dataset.slot;
      $$('.slot-pill', $('#reschedSlots', body)).forEach(p => p.classList.remove('selected'));
      btn.classList.add('selected');
    });
    $('#reschedForm', body).addEventListener('submit', async e => {
      e.preventDefault();
      try {
        await api(`/api/appointments/${encodeURIComponent(appt.id)}`, {
          method: 'PATCH',
          body: {
            date: $('#reschedDate', body).value,
            time: $('#reschedTime', body).value
          }
        });
        closeDialog(dlg);
        showToast('Appointment rescheduled!');
        await loadAppointments();
        await loadDoctorSlots();
      } catch (err) {
        showToast(err.message);
      }
    });
  }

  function initBooking() {
    const dateEl = $('#appointmentDate');
    dateEl.min = todayISO();
    dateEl.value = todayISO();

    const ids = ['patientName', 'patientPhone', 'doctorSelect', 'appointmentDate', 'appointmentTime'];
    ids.forEach(id => document.getElementById(id).addEventListener('input', () => setError(id, '')));

    $('#doctorSelect').addEventListener('change', () => {
      syncVisitTypeAvailability();
      loadDoctorSlots();
    });
    dateEl.addEventListener('change', () => loadDoctorSlots());

    $('#slotPicker').addEventListener('click', e => {
      const pill = e.target.closest('.slot-pill[data-slot]');
      if (!pill || pill.disabled) return;
      $('#appointmentTime').value = pill.dataset.slot;
      setError('appointmentTime', '');
      $$('.slot-pill', $('#slotPicker')).forEach(p => p.classList.remove('selected'));
      pill.classList.add('selected');
    });

    $('#bookingForm').addEventListener('submit', async e => {
      e.preventDefault();
      const patient = $('#patientName').value.trim();
      const phone = $('#patientPhone').value.trim();
      const doctorId = $('#doctorSelect').value;
      const date = $('#appointmentDate').value;
      const time = $('#appointmentTime').value;
      const visitType = $('#visitTypeSelect').value;
      const reason = $('#appointmentReason').value.trim();

      const errors = {
        patientName: patient.length < 2 ? 'Please enter the patient name.' : '',
        patientPhone: !validPhone(phone) ? 'Enter a valid 10-digit phone number.' : '',
        doctorSelect: !doctorId ? 'Please select a doctor.' : '',
        appointmentDate: !date ? 'Choose a date.' : (date < todayISO() ? 'Pick today or a future date.' : ''),
        appointmentTime: !time ? 'Choose a time slot.' : ''
      };
      ids.forEach(id => setError(id, errors[id]));
      const firstBad = ids.find(id => errors[id]);
      if (firstBad) { document.getElementById(firstBad).focus(); return; }

      const submitBtn = $('#bookingSubmitBtn');
      submitBtn.disabled = true;
      try {
        const { appointment: appt } = await api('/api/appointments', {
          method: 'POST',
          body: { patient, phone, doctorId, date, time, visitType, reason }
        });
        await loadAppointments();
        await loadDoctorSlots();

        $('#bookingMessage').innerHTML = `
          <div class="confirm">
            <h3>Appointment confirmed (${esc(appt.bookingCode)})</h3>
            <p><b>Patient:</b> ${esc(appt.patient)}</p>
            <p><b>Doctor:</b> ${esc(appt.doctor)}</p>
            <p><b>When:</b> ${esc(formatDate(appt.date))} at ${esc(formatTime(appt.time))} (${appt.visitType === 'video' ? 'Video' : 'In-Clinic'})</p>
          </div>`;
        showToast(`Booked! Code: ${appt.bookingCode}`);
        $('#appointmentTime').value = '';
        $('#appointmentReason').value = '';
      } catch (err) {
        showToast(err.message);
        $('#bookingMessage').innerHTML = `<div class="urgency-note">${esc(err.message)}</div>`;
      } finally {
        submitBtn.disabled = false;
      }
    });

    $$('[data-appt-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        $$('[data-appt-filter]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.apptFilter = btn.dataset.apptFilter;
        renderAppointments();
      });
    });

    $('#appointmentList').addEventListener('click', async e => {
      const passBtn = e.target.closest('[data-pass]');
      if (passBtn) {
        const appt = state.appointments.find(a => a.id === passBtn.dataset.pass);
        if (appt) openPassModal(appt);
        return;
      }
      const reschedBtn = e.target.closest('[data-resched]');
      if (reschedBtn) {
        const appt = state.appointments.find(a => a.id === reschedBtn.dataset.resched);
        if (appt) openRescheduleModal(appt);
        return;
      }
      const cancelBtn = e.target.closest('[data-cancel]');
      if (cancelBtn) {
        try {
          await api(`/api/appointments/${encodeURIComponent(cancelBtn.dataset.cancel)}`, {
            method: 'PATCH',
            body: { status: 'cancelled' }
          });
          showToast('Appointment cancelled & slot freed.');
          await loadAppointments();
          await loadDoctorSlots();
        } catch (err) {
          showToast(err.message);
        }
        return;
      }
      const remBtn = e.target.closest('[data-remove]');
      if (remBtn) {
        try {
          await api(`/api/appointments/${encodeURIComponent(remBtn.dataset.remove)}`, { method: 'DELETE' });
          showToast('Appointment removed from history.');
          await loadAppointments();
        } catch (err) {
          showToast(err.message);
        }
      }
    });

    $('#apptModalClose').addEventListener('click', () => closeDialog($('#apptModal')));
    $('#apptModal').addEventListener('click', e => { if (e.target === $('#apptModal')) closeDialog($('#apptModal')); });
    $('#doctorModalClose').addEventListener('click', () => closeDialog($('#doctorModal')));
    $('#doctorModal').addEventListener('click', e => { if (e.target === $('#doctorModal')) closeDialog($('#doctorModal')); });
  }

  /* ══════════════════════════════════════════════
     HEALTH HUB: VITALS & REMINDERS
     ══════════════════════════════════════════════ */
  async function loadVitals() {
    try {
      const { vitals } = await api('/api/vitals');
      const latestBox = $('#vitalsLatest');
      const list = $('#vitalsHistoryList');

      if (!vitals.length) {
        latestBox.innerHTML = '';
        list.innerHTML = '<li class="muted small">No vitals logged yet.</li>';
        return;
      }

      const v = vitals[0];
      const pills = [];
      if (v.bmi != null) pills.push(`<div class="vital-pill"><strong>BMI: ${v.bmi}</strong>${esc(v.bmiCategory)}</div>`);
      if (v.bpSystolic != null) pills.push(`<div class="vital-pill"><strong>BP: ${v.bpSystolic}/${v.bpDiastolic}</strong>${esc(v.bpCategory)}</div>`);
      if (v.sugarMgDl != null) pills.push(`<div class="vital-pill"><strong>Sugar: ${v.sugarMgDl} mg/dL</strong>${esc(v.sugarCategory)}</div>`);
      if (v.tempF != null) pills.push(`<div class="vital-pill"><strong>Temp: ${v.tempF}°F</strong>${esc(v.tempCategory)}</div>`);
      latestBox.innerHTML = pills.join('');

      list.innerHTML = vitals.slice(0, 5).map(item => {
        const parts = [];
        if (item.bmi != null) parts.push(`BMI ${item.bmi}`);
        if (item.bpSystolic != null) parts.push(`BP ${item.bpSystolic}/${item.bpDiastolic}`);
        if (item.sugarMgDl != null) parts.push(`Sugar ${item.sugarMgDl}`);
        if (item.tempF != null) parts.push(`${item.tempF}°F`);
        return `
          <li class="vital-row">
            <div>
              <strong>${esc(parts.join(' · ') || 'Vitals log')}</strong>
              ${item.notes ? `<div class="muted small">${esc(item.notes)}</div>` : ''}
            </div>
            <button type="button" class="hist-del" data-del-vital="${esc(item.id)}" aria-label="Delete vital entry">&times;</button>
          </li>`;
      }).join('');
    } catch { /* ignore */ }
  }

  async function loadReminders() {
    try {
      const { reminders } = await api('/api/reminders');
      const list = $('#reminderList');
      const doneCount = reminders.filter(r => r.takenToday).length;
      $('#reminderProgress').textContent = `${doneCount}/${reminders.length} done`;

      if (!reminders.length) {
        list.innerHTML = '<li class="muted small">No medicine reminders yet. Add your first one above.</li>';
        return;
      }

      list.innerHTML = reminders.map(r => `
        <li class="reminder-row ${r.takenToday ? 'done' : ''}">
          <label class="reminder-left">
            <input type="checkbox" data-toggle-rem="${esc(r.id)}" ${r.takenToday ? 'checked' : ''}>
            <div>
              <strong>${esc(r.medicineName)} (${esc(r.dosage)})</strong>
              <div class="muted small">${esc(formatTime(r.timeOfDay))} · ${esc(r.frequency)}</div>
            </div>
          </label>
          <button type="button" class="hist-del" data-del-rem="${esc(r.id)}" aria-label="Delete reminder">&times;</button>
        </li>`).join('');
    } catch { /* ignore */ }
  }

  function initToolkit() {
    $('#vitalsForm').addEventListener('submit', async e => {
      e.preventDefault();
      try {
        await api('/api/vitals', {
          method: 'POST',
          body: {
            heightCm: $('#vitalHeight').value,
            weightKg: $('#vitalWeight').value,
            bpSystolic: $('#vitalBpSys').value,
            bpDiastolic: $('#vitalBpDia').value,
            sugarMgDl: $('#vitalSugar').value,
            tempF: $('#vitalTemp').value,
            notes: $('#vitalNotes').value.trim()
          }
        });
        showToast('Vitals calculated and saved!');
        $('#vitalNotes').value = '';
        await loadVitals();
      } catch (err) {
        showToast(err.message);
      }
    });

    $('#vitalsHistoryList').addEventListener('click', async e => {
      const del = e.target.closest('[data-del-vital]');
      if (!del) return;
      await api(`/api/vitals/${encodeURIComponent(del.dataset.delVital)}`, { method: 'DELETE' });
      await loadVitals();
    });

    $('#reminderForm').addEventListener('submit', async e => {
      e.preventDefault();
      try {
        await api('/api/reminders', {
          method: 'POST',
          body: {
            medicineName: $('#remName').value.trim(),
            dosage: $('#remDosage').value.trim(),
            timeOfDay: $('#remTime').value,
            frequency: $('#remFreq').value.trim()
          }
        });
        $('#remName').value = '';
        $('#remDosage').value = '';
        showToast('Reminder added!');
        await loadReminders();
      } catch (err) {
        showToast(err.message);
      }
    });

    $('#reminderList').addEventListener('change', async e => {
      const cb = e.target.closest('[data-toggle-rem]');
      if (!cb) return;
      await api(`/api/reminders/${encodeURIComponent(cb.dataset.toggleRem)}`, {
        method: 'PATCH',
        body: { takenToday: cb.checked }
      });
      await loadReminders();
    });

    $('#reminderList').addEventListener('click', async e => {
      const del = e.target.closest('[data-del-rem]');
      if (!del) return;
      await api(`/api/reminders/${encodeURIComponent(del.dataset.delRem)}`, { method: 'DELETE' });
      await loadReminders();
    });
  }

  /* ══════════════════════════════════════════════
     EMERGENCY SOS & CONTACT FORM
     ══════════════════════════════════════════════ */
  function openSosModal() {
    $('#sosResult').innerHTML = '';
    if (state.user) {
      if (!$('#sosName').value) $('#sosName').value = state.user.name;
      if (!$('#sosPhone').value) $('#sosPhone').value = state.user.phone;
    }
    openDialog($('#sosModal'));
  }

  function initSosAndContact() {
    const sosDlg = $('#sosModal');
    $('#sosBtn').addEventListener('click', openSosModal);
    $('#sosModalClose').addEventListener('click', () => closeDialog(sosDlg));
    sosDlg.addEventListener('click', e => { if (e.target === sosDlg) closeDialog(sosDlg); });

    $('#sosForm').addEventListener('submit', async e => {
      e.preventDefault();
      try {
        const res = await api('/api/emergency-requests', {
          method: 'POST',
          body: {
            callerName: $('#sosName').value.trim(),
            phone: $('#sosPhone').value.trim(),
            emergencyType: $('#sosType').value,
            locationText: $('#sosLocation').value.trim(),
            notes: $('#sosNotes').value.trim(),
            lat: state.userLat,
            lng: state.userLng
          }
        });
        const nh = res.request.nearestHospital;
        $('#sosResult').innerHTML = `
          <div class="confirm">
            <h3>Emergency Request Logged (${esc(res.request.id)})</h3>
            ${nh ? `<p><b>Nearest 24x7 ER:</b> ${esc(nh.name)} — <a href="${telHref(nh.emergencyPhone)}">${esc(nh.emergencyPhone)}</a></p>
                    <p><a href="${dirHref(nh.lat, nh.lng)}" target="_blank" rel="noopener">Open Directions to ER</a></p>` : ''}
            <p class="small">If immediate life threat exists, also call <b>112</b> or <b>108</b> now.</p>
          </div>`;
        showToast('Nearest ER located & callback logged!');
      } catch (err) {
        showToast(err.message);
      }
    });

    $('#contactForm').addEventListener('submit', async e => {
      e.preventDefault();
      try {
        const res = await api('/api/contact', {
          method: 'POST',
          body: {
            name: $('#contactName').value.trim(),
            email: $('#contactEmail').value.trim(),
            phone: $('#contactPhone').value.trim(),
            topic: $('#contactTopic').value,
            message: $('#contactMessage').value.trim()
          }
        });
        $('#contactStatus').innerHTML = `<div class="confirm"><p>${esc(res.message)}</p></div>`;
        $('#contactMessage').value = '';
        showToast('Message sent to CareNova team!');
      } catch (err) {
        $('#contactStatus').innerHTML = `<div class="urgency-note">${esc(err.message)}</div>`;
      }
    });
  }

  /* ══════════════════════════════════════════════
     BOOT
     ══════════════════════════════════════════════ */
  async function init() {
    $('#year').textContent = new Date().getFullYear();

    initNav();
    initMaps();
    initLists();
    initAuth();
    initSymptoms();
    initBooking();
    initToolkit();
    initSosAndContact();

    try {
      const [health, me] = await Promise.all([api('/api/health'), api('/api/auth/me')]);
      if (health.counts) {
        $('#statDoctors').textContent = health.counts.doctors;
        $('#statHospitals').textContent = health.counts.hospitals;
        $('#statSpecialties').textContent = health.counts.specialties;
      }
      state.user = me.user || null;
      refreshAuthUI();
    } catch {
      showToast('Could not connect to CareNova backend.');
    }

    await Promise.all([
      fetchDoctors(),
      fetchHospitals(),
      syncUserBoundData()
    ]);
    loadDoctorSlots();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
