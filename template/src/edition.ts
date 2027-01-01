import { THEME } from "./data";
export const editions = {
  original: "#030409",
  press: "#f5f2e9",
  jade: "#030d0c",
  blueprint: "#031867",
};
export type Edition = keyof typeof editions;
export const edition: Edition = THEME;
export const press = edition === "press";
export const jade = edition === "jade";
export const blueprint = edition === "blueprint";
export const custom = edition !== "original";
