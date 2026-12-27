// Local artwork also covers the library when remote posters are disabled.
const coastline = `<svg class="lib-sky" viewBox="0 0 400 270" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs>
    <linearGradient id="sky" x2="0" y2="1">
      <stop stop-color="#29245f"/><stop offset=".38" stop-color="#b46993"/>
      <stop offset=".63" stop-color="#ffab75"/><stop offset="1" stop-color="#20225e"/>
    </linearGradient>
    <radialGradient id="halo">
      <stop stop-color="#fff6bc"/><stop offset=".35" stop-color="#ffb269" stop-opacity=".8"/>
      <stop offset="1" stop-color="#ff7f59" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="bay" x2="0" y2="1">
      <stop stop-color="#ef9893"/><stop offset=".34" stop-color="#8273a5"/><stop offset="1" stop-color="#20254e"/>
    </linearGradient>
    <path id="pine" d="M0 0l-4 11 2-1-5 11 4-2-6 12 8-2v6h2v-6l8 2-6-12 4 2-5-11 2 1z"/>
  </defs>
  <path fill="url(#sky)" d="M0 0h400v270H0z"/>
  <circle cx="250" cy="126" r="134" fill="url(#halo)"/>
  <circle cx="250" cy="126" r="39" fill="#fff2c2"/>
  <g fill="#fff0ea" opacity=".74">
    <circle cx="55" cy="68" r="1"/><circle cx="364" cy="44" r="1.3"/><circle cx="215" cy="48" r="1"/>
    <circle cx="135" cy="79" r=".8"/><circle cx="176" cy="32" r="1.2"/><circle cx="286" cy="63" r=".8"/>
    <path d="M109 47h3l1-4 1 4h3l-3 1-1 4-1-4zM317 29h2l1-3 1 3h2l-2 1-1 3-1-3z"/>
  </g>
  <path fill="#ffd4b3" opacity=".46" d="M0 84l112 5-62 3H0zM400 78l-120 8 78 1 42-4zM163 114l80 4-39 1zM400 117l-141 13 82-2z"/>
  <path stroke="#563859" fill="none" stroke-linecap="round" stroke-width="1.6" d="M149 89q6-1 9 4 3-6 9-6m7-11q4 0 6 3 3-5 7-4m-56 25q3-1 5 2 2-3 5-3"/>
  <path fill="#9b6481" d="M0 108l82 18 27-9 87 38 26-8 19 6 51-14 46-25 22 6 40-12v79H0z"/>
  <path fill="#595788" d="M0 94l32 13 15-2 36 22 48 9 36 21 51 15 17-1 44-16 53-8 68-28v66H0z"/>
  <path fill="url(#bay)" d="M0 169h400v101H0z"/>
  <path fill="#ffd8aa" d="M218 170h59l-18 2 11 2-34 1 14-3zm13 8h45l-31 3zm-5 5h34l-9 2zm14 6h34l-11 1h-36zm-26 8h46l-23 2zm25 7h31l-36 2zm-9 10h23l-15 1z"/>
  <path fill="#423f72" d="M400 132l-30-8-42 17-14 16-32 8-12 8h130zM0 110l100 37 23 1 15 10 39 6 29 10H0z"/>
  <g transform="translate(317 96)">
    <path fill="#ffdfb1" d="M-4 14h8l4 43H-8z"/><path fill="#b65062" d="M-5 22H5l1 9H-6zm-2 19H7l1 8H-8z"/>
    <path fill="#1a244c" d="M-7 6L0 0l7 6H5v7h3v3H-8v-3h3V6zM-15 53v-9h-11v12zM-29 44l8-6 9 6z"/>
    <path fill="#fff6a7" d="M-3 7h6v5h-6zm-20 39h3v4h-3z"/>
    <path fill="#ffe5ab" opacity=".25" d="M-3 8l-82-13v25l82-9z"/>
  </g>
  <path fill="#22284d" d="M400 105l-44 33-17 4-12 9-24-1-14 10 39 3 16 13 56 6zM0 123l77 23 28 20 30 8 43 5 13 8H0z"/>
  <g fill="#20274d">
    ${[8,44,16,39,27,18,38,47,78,65,80,94,111,109,128].map((h,i) =>
      '<use href="#pine" transform="translate(' + (127-i*10) + ' ' + (180-h-i*1.7) + ') scale(' + h/30 + ')"/>').join('')}
  </g>
  <g transform="translate(194 179)">
    <path fill="#fff0ce" d="M0 0v22h-13zm2 6 9 16H2z"/><path fill="#232749" d="M-15 23h29l-5 4h-20z"/>
    <path fill="#ffe6bf" opacity=".5" d="M-10 30H9l-6 2h-9zM-6 34H6l-3 1z"/>
  </g>
  <path fill="#101936" d="M0 159l63 26 32 5 32 22 47 25 29 33H0zm400-3-44 16-16 14-45 16-15 16-29 14-42 38h191z"/>
  <g fill="#101936">
    ${[32,60,46,88,68,135,95].map((h,i) =>
      '<use href="#pine" transform="translate(' + (312+i*16) + ' ' + (211-h-i*4) + ') scale(' + h/30 + ')"/>').join('')}
  </g>
  <path fill="#0b1128" d="M0 192q85 17 180 69l112-17 108-45v71H0z"/>
</svg>`;
