import localFont from "next/font/local";

// The Latin subsets of the Google Fonts releases, unchanged from the npm packages
// @fontsource-variable/archivo and @fontsource/archivo-black, both 5.3.1.
const archivo = localFont({
  src: "./fonts/archivo.woff2",
  weight: "100 900",
  variable: "--font-archivo",
  fallback: ["Helvetica", "Arial", "sans-serif"],
});

const archivoBlack = localFont({
  src: "./fonts/archivo-black.woff2",
  weight: "400",
  variable: "--font-archivo-black",
  fallback: ["Arial Black", "sans-serif"],
});

/** Declares both font variables on the element that carries it. */
export const fontVariables = `${archivo.variable} ${archivoBlack.variable}`;
