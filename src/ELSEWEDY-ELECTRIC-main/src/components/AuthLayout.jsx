import { Link } from "react-router-dom";
import logo from "../assets/logo.png";
import transformerImage from "../assets/login-transformer.png.jpeg";
import { FeatureIcon } from "./AuthIcons";
import "./AuthLayout.css";

const defaultFeatures = [
  { icon: "analysis", title: "AI Powered Analysis" },
  { icon: "engineering", title: "Engineering Intelligence" },
  { icon: "secure", title: "Secure Workspace" },
];

function AuthLayout({
  title,
  description,
  features = defaultFeatures,
  className = "",
  children,
}) {
  return (
    <main className={`auth-layout ${className}`.trim()}>
      <section className="auth-brand-panel" aria-labelledby="auth-brand-title">
        <Link
          to="/home"
          className="auth-brand"
          aria-label="Go to SWEDEC AI home"
        >
          <img src={logo} alt="SWEDEC AI" />
        </Link>

        <div className="auth-brand-content">
          <div className="auth-brand-copy">
            <p className="auth-brand-kicker">
              AI-Powered Transformer Intelligence
            </p>
            <h1 id="auth-brand-title">{title}</h1>
            <p className="auth-brand-description">{description}</p>
          </div>

          <div className="auth-transformer-frame">
            <img
              src={transformerImage}
              alt="AI-powered transformer engineering visualization"
            />
          </div>
        </div>

        <div className="auth-feature-grid">
          {features.map((feature) => (
            <div className="auth-feature-card" key={feature.title}>
              <span className="auth-feature-icon">
                <FeatureIcon name={feature.icon} />
              </span>
              <span className="auth-feature-title">{feature.title}</span>
            </div>
          ))}
        </div>

        <p className="auth-brand-footer">
          Precision engineering. Intelligent decisions. Secure collaboration.
        </p>
      </section>

      <section className="auth-form-panel" aria-label="Account access">
        <div className="auth-form-container">{children}</div>
      </section>
    </main>
  );
}

export default AuthLayout;
