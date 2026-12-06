/* ZypoOps One — Keycloak 26.0.7 Editorial Portal Theme (Exact ZypoDiagnostic One UI) */
(function () {
  document.addEventListener('DOMContentLoaded', function () {
    // Default to warm cream light theme matching ZypoDiagnostic One; honour explicit toggle
    var THEME_KEY = 'zypoops-console.theme';
    var saved = 'light';
    try {
      var t = localStorage.getItem(THEME_KEY);
      if (t === 'dark' || t === 'light') saved = t;
    } catch (e) {}
    document.documentElement.setAttribute('data-theme', saved);

    // 1. Inject full-viewport #editorial-bg-stage SVG
    if (!document.getElementById('editorial-bg-stage')) {
      var bg = document.createElement('div');
      bg.id = 'editorial-bg-stage';
      bg.setAttribute('aria-hidden', 'true');
      bg.innerHTML = '<svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMax slice" fill="none" xmlns="http://www.w3.org/2000/svg">  <defs>    <pattern id="zop-amber-dots" x="0" y="0" width="16" height="16" patternUnits="userSpaceOnUse">      <circle cx="5" cy="5" r="2" fill="#2B2E36" fill-opacity="0.52" />      <circle cx="13" cy="13" r="2" fill="#2B2E36" fill-opacity="0.52" />    </pattern>  </defs>  <g opacity="0.68">    <line x1="72" y1="702" x2="1368" y2="702" stroke="#C8C2B4" stroke-width="1.5" stroke-linecap="round" />    <path d="M 80 702 L 320 702 L 332 696 L 342 702 L 352 707 L 362 674 L 372 716 L 382 702 L 398 693 L 414 702 L 1020 702 L 1032 696 L 1042 702 L 1052 707 L 1062 674 L 1072 716 L 1082 702 L 1098 693 L 1114 702 L 1360 702" stroke="#7AC9B9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="horizon-pulse-line" />    <g class="bg-wings">      <rect x="108" y="544" width="54" height="158" rx="8" fill="#F7CB79" stroke="#C8C2B4" stroke-width="1.4" />      <rect x="110" y="546" width="50" height="154" rx="6" fill="url(#zop-amber-dots)" />      <path d="M 186 588 L 186 646 L 266 646" stroke="#C8C2B4" stroke-width="1.4" stroke-linecap="round" />      <path d="M 192 638 Q 226 632 260 596" stroke="#7AC9B9" stroke-width="2.2" stroke-linecap="round" />      <path d="M 251 597 L 260 596 L 259 605" stroke="#7AC9B9" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />      <circle cx="232" cy="619" r="3.5" fill="#F7CB79" stroke="#A69F90" stroke-width="1.2" />      <g>        <rect x="266" y="674" width="64" height="18" rx="6" fill="#FAF8F4" stroke="#C8C2B4" stroke-width="1.5" />        <circle cx="278" cy="696" r="5" fill="#C8C2B4" />        <circle cx="318" cy="696" r="5" fill="#C8C2B4" />        <path d="M 294 674 L 298 584 L 314 584 L 310 674 Z" fill="#FAF8F4" stroke="#C8C2B4" stroke-width="1.5" />        <rect x="272" y="572" width="68" height="14" rx="5" fill="#FFFFFF" stroke="#C8C2B4" stroke-width="1.5" />        <path d="M 304 572 L 296 528" stroke="#C8C2B4" stroke-width="2" stroke-linecap="round" />        <rect x="252" y="458" width="76" height="56" rx="10" fill="#FFFFFF" stroke="#C8C2B4" stroke-width="1.6" />        <rect x="259" y="465" width="62" height="42" rx="6" fill="#E7F5F1" />        <path d="M 288 472 L 268 498 A 32 32 0 0 0 308 498 Z" fill="#7AC9B9" fill-opacity="0.38" class="acoustic-wave-1" />        <path d="M 264 495 A 36 36 0 0 0 312 495" stroke="#7AC9B9" stroke-width="1.8" stroke-linecap="round" class="acoustic-wave-2" />      </g>      <g class="clinician-breathe">        <rect x="356" y="636" width="44" height="10" rx="5" fill="#FFFFFF" stroke="#C8C2B4" stroke-width="1.5" />        <line x1="378" y1="646" x2="378" y2="702" stroke="#C8C2B4" stroke-width="1.6" />        <line x1="362" y1="702" x2="394" y2="702" stroke="#C8C2B4" stroke-width="1.6" stroke-linecap="round" />        <circle cx="384" cy="518" r="15" fill="#FFFFFF" stroke="#B3AC9E" stroke-width="1.6" />        <path d="M 374 510 C 378 500, 396 500, 400 514 C 404 522, 408 524, 412 522" stroke="#8F887A" stroke-width="2.2" stroke-linecap="round" />        <path d="M 366 540 C 366 534, 398 534, 400 546 L 404 614 L 358 614 Z" fill="#FFFFFF" stroke="#B3AC9E" stroke-width="1.6" stroke-linejoin="round" />        <path d="M 374 548 L 336 574 L 316 574" stroke="#B3AC9E" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />        <path d="M 362 614 L 334 616 L 328 694" stroke="#B3AC9E" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />      </g>    </g>    <g class="bg-wings">      <g class="clinician-breathe">        <line x1="1038" y1="604" x2="1158" y2="604" stroke="#C8C2B4" stroke-width="1.8" stroke-linecap="round" />        <line x1="1052" y1="604" x2="1052" y2="702" stroke="#C8C2B4" stroke-width="1.5" />        <line x1="1144" y1="604" x2="1144" y2="702" stroke="#C8C2B4" stroke-width="1.5" />        <path d="M 1064 603 L 1094 603 L 1082 566 L 1054 566 Z" fill="#7AC9B9" stroke="#A69F90" stroke-width="1.4" stroke-linejoin="round" />        <line x1="1064" y1="603" x2="1112" y2="603" stroke="#A69F90" stroke-width="1.8" stroke-linecap="round" />        <circle cx="1132" cy="512" r="15" fill="#FFFFFF" stroke="#B3AC9E" stroke-width="1.6" />        <path d="M 1120 506 C 1126 495, 1144 497, 1147 510" stroke="#8F887A" stroke-width="2.2" stroke-linecap="round" />        <path d="M 1114 536 C 1116 530, 1148 532, 1150 544 L 1154 624 L 1108 624 Z" fill="#FFFFFF" stroke="#B3AC9E" stroke-width="1.6" stroke-linejoin="round" />        <path d="M 1126 548 L 1098 584 L 1084 588" stroke="#B3AC9E" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />        <rect x="1112" y="636" width="46" height="10" rx="5" fill="#FFFFFF" stroke="#C8C2B4" stroke-width="1.5" />        <line x1="1135" y1="646" x2="1135" y2="702" stroke="#C8C2B4" stroke-width="1.6" />        <path d="M 1112 624 L 1084 626 L 1078 696" stroke="#B3AC9E" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />      </g>      <g>        <line x1="1186" y1="646" x2="1256" y2="646" stroke="#C8C2B4" stroke-width="1.6" stroke-linecap="round" />        <rect x="1196" y="604" width="18" height="78" rx="9" fill="#FFFFFF" stroke="#C8C2B4" stroke-width="1.5" />        <path d="M 1198 642 L 1212 642 L 1212 673 A 7 7 0 0 1 1198 673 Z" fill="#F7CB79" fill-opacity="0.72" />        <rect x="1194" y="597" width="22" height="9" rx="3" fill="#F7CB79" stroke="#C8C2B4" stroke-width="1.3" />        <rect x="1228" y="604" width="18" height="78" rx="9" fill="#FFFFFF" stroke="#C8C2B4" stroke-width="1.5" />        <path d="M 1230 636 L 1244 636 L 1244 673 A 7 7 0 0 1 1230 673 Z" fill="#7AC9B9" fill-opacity="0.68" />        <rect x="1226" y="597" width="22" height="9" rx="3" fill="#7AC9B9" stroke="#C8C2B4" stroke-width="1.3" />      </g>      <rect x="1278" y="556" width="54" height="146" rx="8" fill="#F7CB79" stroke="#C8C2B4" stroke-width="1.4" />      <rect x="1280" y="558" width="50" height="142" rx="6" fill="url(#zop-amber-dots)" />    </g>  </g></svg>';
      document.body.insertBefore(bg, document.body.firstChild);
    }

    var loginRoot = document.querySelector('.pf-v5-c-login');

    // 2. Inject Top Header (ZypoSoft. / ZypoOps One + Theme Toggle + Assistance pill)
    if (loginRoot && !document.querySelector('.zop-top-header')) {
      var topHeader = document.createElement('header');
      topHeader.className = 'zop-top-header';
      topHeader.innerHTML =
        '<div class="zop-brand-lockup">' +
        '<div class="zop-brand-mark" aria-hidden="true">' +
        '<svg width="24" height="24" viewBox="0 0 28 28" fill="none">' +
        '<path d="M6 7.5H21.5L8.5 20.5H22.5" stroke="#F7C568" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />' +
        '<circle cx="21.5" cy="7.5" r="2.2" fill="#7AC9B9" />' +
        '<circle cx="7.5" cy="20.5" r="2.2" fill="#FFFFFF" />' +
        '</svg>' +
        '</div>' +
        '<div class="zop-brand-text-col">' +
        '<span class="zop-brand-wordmark">ZypoSoft.</span>' +
        '<span class="zop-brand-subtitle">ZypoOps One</span>' +
        '<span class="zop-brand-link">Operations Console &bull; Control Plane</span>' +
        '</div>' +
        '</div>' +
        '<nav class="zop-header-actions" aria-label="Portal utilities">' +
        '<button type="button" id="zopThemeBtn" class="zop-pill-btn">' + (saved === 'dark' ? 'Dark' : 'Light') + '</button>' +
        '<a href="mailto:support@zyposoft.in" class="zop-pill-btn zop-pill-assist"><span class="zop-dot-teal"></span><span>Assistance</span></a>' +
        '</nav>';
      loginRoot.insertBefore(topHeader, loginRoot.firstChild);

      var themeBtn = document.getElementById('zopThemeBtn');
      if (themeBtn) {
        themeBtn.addEventListener('click', function () {
          var cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
          document.documentElement.setAttribute('data-theme', cur);
          themeBtn.textContent = cur === 'dark' ? 'Dark' : 'Light';
          try { localStorage.setItem(THEME_KEY, cur); } catch (e) {}
        });
      }
    }

    // 3. Inject Enterprise Portal badge + subtitle inside card header
    var pageTitle = document.getElementById('kc-page-title');
    if (pageTitle && !document.querySelector('.zop-card-badge-wrap')) {
      var badge = document.createElement('div');
      badge.className = 'zop-card-badge-wrap';
      badge.innerHTML = '<span class="zop-card-badge"><span class="zop-dot-teal"></span><span>Enterprise Portal</span></span>';
      pageTitle.insertAdjacentElement('beforebegin', badge);
    }
    var loginForm = document.getElementById('kc-form-login');
    if (loginForm && pageTitle && !document.querySelector('.zop-auth-subtitle')) {
      var sub = document.createElement('p');
      sub.className = 'zop-auth-subtitle';
      sub.textContent = 'Sign in to access your ZypoOps One workspace.';
      pageTitle.insertAdjacentElement('afterend', sub);
    }

    // 4. Inject subtle card footer
    var mainCard = document.querySelector('.pf-v5-c-login__main');
    if (mainCard && !document.querySelector('.zop-card-foot')) {
      var cardFoot = document.createElement('div');
      cardFoot.className = 'zop-card-foot';
      cardFoot.innerHTML =
        '<span>Authorised operators only</span>' +
        '<span style="display:inline-flex;align-items:center;gap:6px;"><span class="zop-emerald-dot"></span><span>Enterprise Portal</span></span>';
      mainCard.appendChild(cardFoot);
    }

    // 5. Inject 3-column bottom footer
    if (loginRoot && !document.querySelector('.zop-bottom-footer')) {
      var bottomFooter = document.createElement('footer');
      bottomFooter.className = 'zop-bottom-footer';
      bottomFooter.innerHTML =
        '<div>Zyposoft Technologies Private Limited</div>' +
        '<div class="zop-footer-tagline">ZypoOps One &bull; Operations Control Plane</div>' +
        '<div><a href="mailto:support@zyposoft.in">support@zyposoft.in</a></div>';
      loginRoot.appendChild(bottomFooter);
    }

    // 6. Prevent duplicate submissions
    var forms = document.querySelectorAll('form');
    forms.forEach(function (form) {
      form.addEventListener('submit', function () {
        var submitBtn = form.querySelector('button[type="submit"], input[type="submit"]');
        if (!submitBtn || submitBtn.disabled) return;
        submitBtn.disabled = true;
        if (submitBtn.tagName === 'BUTTON') {
          var label = (submitBtn.textContent || '').trim().toLowerCase();
          if (label.indexOf('sign in') >= 0) submitBtn.textContent = 'Signing in…';
          else if (label.indexOf('send') >= 0) submitBtn.textContent = 'Sending reset link…';
          else if (label.indexOf('update') >= 0) submitBtn.textContent = 'Updating password…';
        }
      });
    });
  });
})();
