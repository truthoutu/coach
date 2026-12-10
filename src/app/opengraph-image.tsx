import { ImageResponse } from "next/og";

export const alt = "COACH — Luxury Bags, Shoes & Accessories";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          background: "#f7f3ed",
          color: "#1a1a1a",
          fontFamily: "Georgia, serif",
          position: "relative",
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 28,
            border: "1px solid #b08d57",
            display: "flex",
          }}
        />
        <div style={{ fontSize: 92, letterSpacing: 18, fontWeight: 500 }}>
          COACH
        </div>
        <div
          style={{
            width: 110,
            height: 2,
            background: "#b08d57",
            marginTop: 30,
            marginBottom: 28,
          }}
        />
        <div
          style={{
            fontSize: 25,
            letterSpacing: 7,
            textTransform: "uppercase",
          }}
        >
          Luxury Bags · Shoes · Accessories
        </div>
        <div
          style={{
            position: "absolute",
            bottom: 64,
            fontFamily: "Arial, sans-serif",
            fontSize: 17,
            letterSpacing: 4,
            color: "#756b5e",
          }}
        >
          CURATED STYLE, EVERY DAY
        </div>
      </div>
    ),
    { ...size },
  );
}
