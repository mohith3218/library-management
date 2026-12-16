import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/react";
configure({ asyncUtilTimeout: 5_000 });
if (typeof window !== "undefined")
  Object.defineProperty(window, "scrollTo", {
    writable: true,
    value: () => {},
  });
if (typeof window !== "undefined")
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {},
    }),
  });
