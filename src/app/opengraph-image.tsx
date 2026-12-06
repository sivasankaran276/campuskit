import { ImageResponse } from "next/og";

export const alt =
  "CampusKit — Privacy-first student & engineering utilities. Zero uploads.";

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

const CATEGORY_PILLS = [
  { label: "PDF", dot: "#60a5fa" },
  { label: "Electronics", dot: "#fbbf24" },
  { label: "Academics", dot: "#a78bfa" },
  { label: "Images", dot: "#fb7185" },
  { label: "BYOK AI", dot: "#fb923c" },
] as const;

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#0b0b0d",
          backgroundImage:
            "radial-gradient(rgba(255, 255, 255, 0.12) 1.25px, transparent 1.25px)",
          backgroundSize: "24px 24px",
          padding: "56px 64px",
          position: "relative",
          color: "#f4f4f5",
          fontFamily: "sans-serif",
        }}
      >
        {/* Subtle Signal Orange ambient workbench glow */}
        <div
          style={{
            position: "absolute",
            top: "-120px",
            right: "-80px",
            width: "520px",
            height: "520px",
            borderRadius: "9999px",
            backgroundImage:
              "radial-gradient(circle, rgba(251, 146, 60, 0.18) 0%, rgba(251, 146, 60, 0) 70%)",
            display: "flex",
          }}
        />

        {/* Top Row: Brand Mark + Signal Orange Status Pill */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "14px",
            }}
          >
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "12px",
                backgroundColor: "#f4f4f5",
                color: "#0b0b0d",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <svg width="24" height="24" viewBox="0 0 18 18" fill="none">
                <rect x="2" y="2" width="5.5" height="5.5" rx="1.2" fill="#0b0b0d" />
                <rect
                  x="10.5"
                  y="2"
                  width="5.5"
                  height="5.5"
                  rx="1.2"
                  stroke="#0b0b0d"
                  strokeWidth="1.6"
                />
                <rect
                  x="2"
                  y="10.5"
                  width="5.5"
                  height="5.5"
                  rx="1.2"
                  stroke="#0b0b0d"
                  strokeWidth="1.6"
                />
                <circle cx="13.25" cy="13.25" r="2.6" fill="#0b0b0d" />
              </svg>
            </div>
            <span
              style={{
                fontSize: "20px",
                fontWeight: 600,
                letterSpacing: "0.04em",
                color: "#a1a1aa",
                fontFamily: "monospace",
              }}
            >
              SWISS ENGINEERING WORKBENCH
            </span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              borderRadius: "9999px",
              border: "1px solid rgba(251, 146, 60, 0.45)",
              backgroundColor: "rgba(251, 146, 60, 0.12)",
              padding: "10px 20px",
            }}
          >
            <div
              style={{
                width: "9px",
                height: "9px",
                borderRadius: "9999px",
                backgroundColor: "#fb923c",
                display: "flex",
              }}
            />
            <span
              style={{
                fontSize: "16px",
                fontWeight: 700,
                letterSpacing: "0.08em",
                color: "#fb923c",
                fontFamily: "monospace",
              }}
            >
              100% LOCAL · OFFLINE PWA · 29 TOOLS
            </span>
          </div>
        </div>

        {/* Centerpiece: Title & Subtitle */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "20px",
            maxWidth: "960px",
          }}
        >
          <div
            style={{
              fontSize: "88px",
              fontWeight: 800,
              letterSpacing: "-0.04em",
              lineHeight: 1.02,
              color: "#f4f4f5",
              display: "flex",
            }}
          >
            CampusKit
          </div>
          <div
            style={{
              fontSize: "32px",
              fontWeight: 400,
              lineHeight: 1.35,
              color: "#a1a1aa",
              display: "flex",
            }}
          >
            Privacy-first student &amp; engineering utilities. Zero uploads.
          </div>
        </div>

        {/* Bottom Row: Compact Category Pills + Domain */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            paddingTop: "28px",
            borderTop: "1px solid rgba(255, 255, 255, 0.1)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
            }}
          >
            {CATEGORY_PILLS.map((pill) => (
              <div
                key={pill.label}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  borderRadius: "9999px",
                  border: "1px solid rgba(255, 255, 255, 0.14)",
                  backgroundColor: "#131316",
                  padding: "10px 18px",
                  fontSize: "18px",
                  fontWeight: 600,
                  color: "#e4e4e7",
                }}
              >
                <div
                  style={{
                    width: "8px",
                    height: "8px",
                    borderRadius: "9999px",
                    backgroundColor: pill.dot,
                    display: "flex",
                  }}
                />
                <span>{pill.label}</span>
              </div>
            ))}
          </div>

          <span
            style={{
              fontSize: "16px",
              fontWeight: 500,
              color: "#71717a",
              fontFamily: "monospace",
            }}
          >
            campuskit-gules.vercel.app
          </span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
