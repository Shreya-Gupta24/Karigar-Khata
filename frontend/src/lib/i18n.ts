import type { SupportedLang } from "@/types/contracts";
import { commonDict } from "./i18n/common";
import { voiceDict } from "./i18n/voice";
import { karigarDict } from "./i18n/karigar";

export function getDictionary(lang: SupportedLang) {
  return {
    ...commonDict[lang],
    ...voiceDict[lang],
    ...karigarDict[lang],
  };
}

export { commonDict, voiceDict, karigarDict };
