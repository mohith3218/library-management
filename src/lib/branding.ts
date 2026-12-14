export const APP_NAME = "LibFlow 360";
export const APP_SUBTITLE = "Digital Library Management System";
export const APP_TITLE = `${APP_NAME} — ${APP_SUBTITLE}`;

const institutionName = import.meta.env.VITE_INSTITUTION_NAME?.trim();
export const brandSubtitle = institutionName || APP_SUBTITLE;
export const institutionLogo = import.meta.env.VITE_INSTITUTION_LOGO_URL?.trim();
