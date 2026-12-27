import fs from "node:fs";
import path from "node:path";
import type { GalleryAlbum } from "@/types/config";
import { url } from "@/utils/url-utils";

export interface GalleryPhotoMeta {
	src: string;
	thumb: string;
	width?: number;
	height?: number;
	alt?: string;
}

function withBase(assetPath: string): string {
	if (!assetPath) return "";
	if (/^(https?:)?\/\//i.test(assetPath) || /^(data|blob):/i.test(assetPath)) {
		return assetPath;
	}
	const normalizedPath = assetPath.startsWith("/")
		? assetPath
		: `/${assetPath}`;
	const base = import.meta.env.BASE_URL || "/";
	if (base !== "/" && normalizedPath.startsWith(base)) {
		return normalizedPath;
	}
	return url(normalizedPath);
}

/**
 * 快速从 WebP / PNG / JPEG 文件头解析图片尺寸（避免阻塞构建）
 */
function readImageDimensions(
	filePath: string,
): { width: number; height: number } | undefined {
	try {
		const fd = fs.openSync(filePath, "r");
		const buf = Buffer.alloc(65536);
		const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
		fs.closeSync(fd);
		if (bytesRead < 30) return undefined;

		// WebP: RIFF....WEBP
		if (
			buf.toString("ascii", 0, 4) === "RIFF" &&
			buf.toString("ascii", 8, 12) === "WEBP"
		) {
			const chunk = buf.toString("ascii", 12, 16);
			if (chunk === "VP8X") {
				const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
				const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
				return { width, height };
			}
			if (chunk === "VP8 " && bytesRead >= 30) {
				const width = buf.readUInt16LE(26) & 0x3fff;
				const height = buf.readUInt16LE(28) & 0x3fff;
				return { width, height };
			}
			if (chunk === "VP8L" && bytesRead >= 25) {
				const bits = buf.readUInt32LE(21);
				const width = (bits & 0x3fff) + 1;
				const height = ((bits >> 14) & 0x3fff) + 1;
				return { width, height };
			}
		}

		// PNG
		if (buf[0] === 0x89 && buf.toString("ascii", 1, 4) === "PNG") {
			return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
		}

		// JPEG
		if (buf[0] === 0xff && buf[1] === 0xd8) {
			let offset = 2;
			while (offset + 9 < bytesRead) {
				if (buf[offset] !== 0xff) break;
				const marker = buf[offset + 1];
				if (
					marker === 0xc0 ||
					marker === 0xc1 ||
					marker === 0xc2
				) {
					return {
						height: buf.readUInt16BE(offset + 5),
						width: buf.readUInt16BE(offset + 7),
					};
				}
				const len = buf.readUInt16BE(offset + 2);
				if (len < 2) break;
				offset += 2 + len;
			}
		}
	} catch {
		return undefined;
	}
	return undefined;
}

/**
 * 扫描相册目录中的所有图片文件（含缩略图和宽高信息）
 */
export function scanAlbumPhotoMetas(albumId: string): GalleryPhotoMeta[] {
	const dir = path.join(process.cwd(), "public", "gallery", albumId);
	if (!fs.existsSync(dir)) return [];
	const files = fs
		.readdirSync(dir)
		.filter((f) => /\.(jpe?g|png|webp|avif|gif)$/i.test(f))
		.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

	// 将 cover.* 排到第一位
	const coverIdx = files.findIndex((f) => /^cover\./i.test(f));
	if (coverIdx > 0) {
		const [coverFile] = files.splice(coverIdx, 1);
		files.unshift(coverFile);
	}

	const localPhotos: GalleryPhotoMeta[] = files.map((f) => {
		const fullPath = path.join(dir, f);
		const baseName = f.replace(/\.[^.]+$/, "");
		const thumbFile = path.join(dir, "thumbs", `${baseName}.webp`);
		const hasThumb = fs.existsSync(thumbFile);
		const dims = readImageDimensions(hasThumb ? thumbFile : fullPath);
		return {
			src: withBase(`/gallery/${albumId}/${f}`),
			thumb: hasThumb
				? withBase(`/gallery/${albumId}/thumbs/${baseName}.webp`)
				: withBase(`/gallery/${albumId}/${f}`),
			width: dims?.width,
			height: dims?.height,
			alt: baseName,
		};
	});

	// 读取 urls.txt 中的远程图片 URL
	const urlsFile = path.join(dir, "urls.txt");
	let remotePhotos: GalleryPhotoMeta[] = [];
	if (fs.existsSync(urlsFile)) {
		remotePhotos = fs
			.readFileSync(urlsFile, "utf-8")
			.split("\n")
			.map((line) => line.trim())
			.filter((line) => line && !line.startsWith("#"))
			.map((remoteUrl) => ({
				src: remoteUrl,
				thumb: remoteUrl,
			}));
	}

	return [...localPhotos, ...remotePhotos];
}

/**
 * 扫描相册目录中的所有图片文件（兼容旧 API）
 */
export function scanAlbumPhotos(albumId: string): string[] {
	return scanAlbumPhotoMetas(albumId).map((p) => p.src);
}

/**
 * 获取相册封面图
 * 优先级：手动指定 > cover.* 文件 > 第一张图片
 */
export function getAlbumCover(album: GalleryAlbum, photos: string[]): string {
	if (album.cover) return withBase(album.cover);
	const coverFile = photos.find((p) => /\/cover\./i.test(p));
	return coverFile || photos[0] || "";
}
