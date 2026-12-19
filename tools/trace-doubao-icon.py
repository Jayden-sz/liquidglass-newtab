"""把彩色图标栅格稿追踪为可用的 SVG（路径通过命令行参数传入）。

三块颜色是纯色平涂，先按最近的品牌色分类，再用 marching squares 取边界。
输出保留原图 130×130 坐标系，中心留白是透明的，所以既能直接显示，
也能作为 CSS mask（alpha 轮廓）使用。
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image
from skimage import measure

if len(sys.argv) < 2:
    raise SystemExit("用法: python tools/trace-doubao-icon.py <源图路径>")
SOURCE = Path(sys.argv[1])
TARGET = Path(__file__).resolve().parents[1] / "public" / "icons" / "engines" / "doubao-work.svg"

COLORS = [
    ("#A568FF", (165, 104, 255)),
    ("#37E1BE", (55, 225, 190)),
    ("#1E37FB", (30, 55, 251)),
]
WHITE = (255, 255, 255)


def classify(pixels: np.ndarray) -> np.ndarray:
    palette = np.array([color for _, color in COLORS] + [WHITE], dtype=float)
    distance = ((pixels[:, :, None, :] - palette[None, None, :, :]) ** 2).sum(axis=3)
    return distance.argmin(axis=2)


def smooth_path(points: np.ndarray, scale: float = 1.0) -> str:
    """闭合多边形 → 三次贝塞尔（Catmull-Rom），避免折线感。"""
    pts = points * scale
    n = len(pts)
    if n < 3:
        return ""
    segments = []
    for i in range(n):
        p0 = pts[(i - 1) % n]
        p1 = pts[i]
        p2 = pts[(i + 1) % n]
        p3 = pts[(i + 2) % n]
        c1 = p1 + (p2 - p0) / 6
        c2 = p2 - (p3 - p1) / 6
        segments.append(
            f"C {c1[0]:.2f} {c1[1]:.2f} {c2[0]:.2f} {c2[1]:.2f} {p2[0]:.2f} {p2[1]:.2f}"
        )
    return f"M {pts[0][0]:.2f} {pts[0][1]:.2f} " + " ".join(segments)


def main() -> None:
    image = Image.open(SOURCE).convert("RGB")
    pixels = np.asarray(image, dtype=float)
    labels = classify(pixels)

    width, height = image.size
    paths = []
    for index, (fill, _) in enumerate(COLORS):
        mask = (labels == index).astype(float)
        contours = measure.find_contours(mask, 0.5, fully_connected="high")
        contours = [c for c in contours if len(c) > 30]
        if not contours:
            continue
        # 取面积最大的外轮廓；这些单色块没有被白色包住的孔洞
        def area(points: np.ndarray) -> float:
            x = points[:, 1]
            y = points[:, 0]
            return abs(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1))) / 2

        contour = max(contours, key=area)
        simplified = measure.approximate_polygon(contour, tolerance=0.85)
        if len(simplified) > 1 and np.allclose(simplified[0], simplified[-1]):
            simplified = simplified[:-1]
        # find_contours 的坐标是 (row, col)，SVG 需要 (x, y)
        points = np.stack([simplified[:, 1], simplified[:, 0]], axis=1)
        paths.append(f'<path d="{smooth_path(points)}" fill="{fill}"/>')

    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" '
        f'width="{width}" height="{height}" role="img" aria-label="豆包">'
        + "".join(paths)
        + "</svg>\n"
    )
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    TARGET.write_text(svg, encoding="utf-8")
    print(f"wrote {TARGET} ({len(svg)} bytes, {len(paths)} paths)")


if __name__ == "__main__":
    main()
