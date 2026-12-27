import { siteConfig } from "../config";
import type I18nKey from "./i18nKey";
import { zh_CN } from "./languages/zh_CN";

export type Translation = {
	[K in I18nKey]: string;
};

// 站点主语言为 zh_CN；仅打包实际使用的语言以减少约 65KB 客户端 JS 体积
// 如需切换至其他语言，请在此按需引入 ./languages/{lang} 并加入 map
const defaultTranslation: Translation = zh_CN;

const map: Record<string, Translation> = {
	zh_cn: zh_CN,
	"zh-cn": zh_CN,
};

export function getTranslation(lang: string): Translation {
	return map[lang.toLowerCase()] || defaultTranslation;
}

export function i18n(key: I18nKey): string {
	const lang = siteConfig.lang || "zh_CN";
	const currentLang = getTranslation(lang);
	return currentLang[key] || defaultTranslation[key];
}
