<template>
  <span class="card back" aria-hidden="true">
    <svg viewBox="0 0 64 90">
      <rect x="4" y="4" width="56" height="82" rx="4" class="frame" />
      <g v-for="turn in [0, 180]" :key="turn" :transform="`rotate(${turn} 32 45)`">
        <path d="M18 42c-2-12-7-16-12-15 1-9 12-11 18-1 1-9 4-14 8-18 4 4 7 9 8 18 6-10 17-8 18 1-5-1-10 3-12 15Z" class="cap" />
        <circle cx="7" cy="28" r="2.600" class="bell" />
        <circle cx="32" cy="8.500" r="2.600" class="bell" />
        <circle cx="57" cy="28" r="2.600" class="bell" />
      </g>
    </svg>
  </span>
</template>
