// 本地图标集（stroke SVG，无外部依赖；SPEC §3 单一本地图标源）
import React from 'react';

const S = ({ children, size = 18 }: { children: React.ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const IconGrid = (p: { size?: number }) => <S {...p}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></S>;
export const IconLayers = (p: { size?: number }) => <S {...p}><path d="M12 3 3 7.5 12 12l9-4.5L12 3Z" /><path d="m3 12.5 9 4.5 9-4.5" /><path d="m3 17 9 4.5 9-4.5" /></S>;
export const IconBuilding = (p: { size?: number }) => <S {...p}><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2" /></S>;
export const IconMic = (p: { size?: number }) => <S {...p}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></S>;
export const IconHistory = (p: { size?: number }) => <S {...p}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l3 3" /></S>;
export const IconGear = (p: { size?: number }) => <S {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9v0a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z" /></S>;
export const IconSearch = (p: { size?: number }) => <S {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></S>;
export const IconCalendar = (p: { size?: number }) => <S {...p}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4M16 3v4M3 10h18" /></S>;
export const IconLock = (p: { size?: number }) => <S {...p}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></S>;
export const IconPlay = (p: { size?: number }) => <S {...p}><path d="M7 5v14l12-7L7 5Z" /></S>;
export const IconPencil = (p: { size?: number }) => <S {...p}><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3Z" /></S>;
export const IconArrowRight = (p: { size?: number }) => <S {...p}><path d="M5 12h14M13 6l6 6-6 6" /></S>;
export const IconArrowLeft = (p: { size?: number }) => <S {...p}><path d="M19 12H5M11 18l-6-6 6-6" /></S>;
export const IconX = (p: { size?: number }) => <S {...p}><path d="M18 6 6 18M6 6l12 12" /></S>;
export const IconCheck = (p: { size?: number }) => <S {...p}><path d="m4 12.5 5 5L20 6.5" /></S>;
export const IconWarn = (p: { size?: number }) => <S {...p}><path d="M12 3 2 20h20L12 3Z" /><path d="M12 10v4M12 17.2v.1" /></S>;
export const IconPlus = (p: { size?: number }) => <S {...p}><path d="M12 5v14M5 12h14" /></S>;
export const IconMerge = (p: { size?: number }) => <S {...p}><path d="M7 3v6c0 3 2 4 5 4s5 1 5 4v4" /><path d="M7 3 4 6M7 3l3 3M17 21l3-3M17 21l-3-3" transform="translate(0 0)" /></S>;
export const IconInbox = (p: { size?: number }) => <S {...p}><path d="M3 13h5l1.5 3h5L16 13h5" /><path d="M5 5h14l2 8v6H3v-6l2-8Z" /></S>;
export const IconSun = (p: { size?: number }) => <S {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></S>;
export const IconMoon = (p: { size?: number }) => <S {...p}><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z" /></S>;
export const IconDoc = (p: { size?: number }) => <S {...p}><path d="M6 2h9l5 5v15H6V2Z" /><path d="M14 2v6h6M9 13h6M9 17h6" /></S>;
export const IconSpark = (p: { size?: number }) => <S {...p}><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" /></S>;
export const IconChevronDown = (p: { size?: number }) => <S {...p}><path d="m6 9 6 6 6-6" /></S>;
export const IconBook = (p: { size?: number }) => <S {...p}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15Z" /><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" /></S>;
export const IconRefresh = (p: { size?: number }) => <S {...p}><path d="M21 12a9 9 0 1 1-2.6-6.4L21 8" /><path d="M21 3v5h-5" /></S>;
export const IconPause = (p: { size?: number }) => <S {...p}><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></S>;
export const IconFilter = (p: { size?: number }) => <S {...p}><path d="M3 5h18l-7 8.5V19l-4 3v-8.5L3 5Z" /></S>;
