import { Link } from "react-router-dom";
import Transformer3DStage from "./Transformer3DStage";

function AuthTriangleShowcase({
  titleId,
  title,
  description,
  capabilitiesTitleId,
  capabilities = [],
  renderIcon,
}) {
  return (
    <section className="login-visual-panel auth-triangle-tab" aria-labelledby={titleId}>
      {/* Animated glowing triangle edge & internal circuit signal traces */}
      <svg
        className="auth-triangle-edge-svg"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="triEdgeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#29b6d1" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#ff3b42" stopOpacity="1" />
            <stop offset="100%" stopColor="#29b6d1" stopOpacity="0.9" />
          </linearGradient>
        </defs>

        {/* Internal animated circuit conduits feeding toward the 3D transformer */}
        <path
          className="tri-circuit-line"
          d="M 0 18 L 28 18 L 38 28 L 56 28"
          fill="none"
        />
        <path
          className="tri-circuit-pulse"
          d="M 0 18 L 28 18 L 38 28 L 56 28"
          fill="none"
        />
        <path
          className="tri-circuit-line"
          d="M 0 82 L 24 82 L 35 71 L 58 71"
          fill="none"
        />
        <path
          className="tri-circuit-pulse tri-circuit-pulse--red"
          d="M 0 82 L 24 82 L 35 71 L 58 71"
          fill="none"
        />
        <path
          className="tri-circuit-line"
          d="M 68 38 L 84 38 L 96 50"
          fill="none"
        />
        <path
          className="tri-circuit-pulse"
          d="M 68 38 L 84 38 L 96 50"
          fill="none"
        />
        <path
          className="tri-circuit-line"
          d="M 68 62 L 84 62 L 96 50"
          fill="none"
        />
        <path
          className="tri-circuit-pulse tri-circuit-pulse--red"
          d="M 68 62 L 84 62 L 96 50"
          fill="none"
        />

        {/* Sculpted right-side triangle border + racing electric signal */}
        <polyline
          className="tri-edge-base"
          points="82,0 100,50 82,100"
          fill="none"
          stroke="url(#triEdgeGrad)"
        />
        <polyline
          className="tri-edge-signal"
          points="82,0 100,50 82,100"
          fill="none"
        />
      </svg>

      {/* Glowing pulsing apex beacon at the triangle's pointing tip */}
      <div className="auth-triangle-apex" aria-hidden="true">
        <span className="auth-triangle-apex-ring" />
        <span className="auth-triangle-apex-core" />
      </div>

      {/* Top brand block */}
      <div className="login-brand-block auth-triangle-safe">
        <Link to="/home" className="login-brand" aria-label="Go to SWEDEC AI home">
          <span className="login-brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path
                d="m13.4 2-8 11h6.2L9.8 22l8.7-12h-6.1L13.4 2Z"
                fill="currentColor"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span className="login-brand-name">SWEDEC AI</span>
        </Link>
        <p className="login-brand-tagline">AI-Powered Transformer Engineering</p>
      </div>

      {/* Headline + Frameless Animated 3D Transformer Bay */}
      <div className="auth-triangle-center">
        <div className="auth-triangle-copy auth-triangle-safe">
          <h1 id={titleId}>{title}</h1>
          <p className="login-visual-description">{description}</p>
        </div>

        <div className="auth-triangle-transformer-bay">
          <div className="auth-bay-telemetry" aria-hidden="true">
            <span className="auth-bay-live-dot" />
            <span>LIVE 3D TWIN</span>
            <i>·</i>
            <span>2.5 MVA · 33/0.4 kV</span>
            <i>·</i>
            <span>ONAN</span>
          </div>

          <div className="auth-bay-holo-rings" aria-hidden="true">
            <span className="auth-bay-ring ring-1" />
            <span className="auth-bay-ring ring-2" />
            <span className="auth-bay-scanline" />
          </div>

          <Transformer3DStage variant="auth" showChips={false} />
        </div>
      </div>

      {/* Bottom compact capabilities strip */}
      {capabilities.length > 0 && (
        <section
          className="login-capabilities auth-triangle-safe"
          aria-labelledby={capabilitiesTitleId}
        >
          <h2 id={capabilitiesTitleId}>PLATFORM CAPABILITIES</h2>
          <div className="login-capability-grid">
            {capabilities.map((item) => (
              <article className="login-capability-card" key={item.title}>
                <span className="login-capability-icon">{renderIcon(item.icon)}</span>
                <h3>{item.title}</h3>
              </article>
            ))}
          </div>
        </section>
      )}
    </section>
  );
}

export default AuthTriangleShowcase;
