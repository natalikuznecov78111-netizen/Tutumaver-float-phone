"use client";
import { useSyncExternalStore } from "react";

export type PhoneAppearance = "day" | "night";
function readAppearance(): PhoneAppearance {
  return typeof document !== "undefined" && document.documentElement.dataset.phoneAppearance === "night" ? "night" : "day";
}
function subscribe(callback: () => void) {
  if (typeof document === "undefined") return () => {};
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-phone-appearance"] });
  return () => observer.disconnect();
}
export function usePhoneAppearance(): PhoneAppearance {
  return useSyncExternalStore(subscribe, readAppearance, () => "day");
}
