
import { useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import Transformer3DStage from "../components/three/Transformer3DStage";
import aboutImage from "../assets/about-transformer.png.jpeg";

function Home() {
  const [inquirySent, setInquirySent] = useState(false);

  return (
    <>
      <Navbar />

      <main>
        {/* HERO SECTION — LIVE 3D TRANSFORMER STUDIO */}
        <section className="hero-section" id="home">
          <div className="hero-content">
            <div className="hero-3d-eyebrow">
              <i aria-hidden="true" />
              3D Spatial Transformer Intelligence
            </div>
            <h1>
              AI-Powered <span>3D Transformer</span> Engineering &amp; Cost Intelligence
            </h1>

            <p>
              Automatically extract customer requirements from PDFs, inspect interactive
              3D transformer assemblies, match BOM supplier codes, and simulate copper
              price volatility in real time.
            </p>

            <div className="hero-3d-actions">
              <Link to="/login" className="hero-3d-cta-primary">
                Launch 3D Workspace <span aria-hidden="true">→</span>
              </Link>
              <Link to="/user-signup" className="hero-3d-cta-secondary">
                Create Free Account
              </Link>
            </div>

            <div className="hero-note">
              Built for complex engineering workflows &amp; ISO/IEC 60076 compliance.
            </div>
          </div>

          <div className="hero-visual">
            <Transformer3DStage variant="hero" />
          </div>
        </section>

        {/* FEATURES */}
        <section className="features-section">
          <div className="feature">
            <span>↗</span>
            <div>
              <h3>Higher Accuracy</h3>
              <p>Validated designs & components</p>
            </div>
          </div>

          <div className="feature">
            <span>⌁</span>
            <div>
              <h3>Lower Costs</h3>
              <p>Smart cost intelligence</p>
            </div>
          </div>

          <div className="feature">
            <span>◈</span>
            <div>
              <h3>Faster Engineering</h3>
              <p>Automate and save time</p>
            </div>
          </div>

          <div className="feature">
            <span>✓</span>
            <div>
              <h3>Reliable Compliance</h3>
              <p>IEC standards & best practices</p>
            </div>
          </div>
        </section>

        {/* ABOUT */}
        <section className="about-section" id="about">
          <div className="about-content">
            <h2>
              ABOUT <span>SW EDEC AI</span>
            </h2>

            <h3>
              Powering the Future of Transformer Engineering
            </h3>

            <p>
              SWEDEC AI is an AI-powered platform that connects transformer
              specifications, engineering, and cost intelligence.
              Our platform helps manufacturers, engineers, and procurement
              teams design accurate, compliant, and cost-efficient
              transformers with confidence.
            </p>

            <div className="about-stats">
              <div>
                <strong>100%</strong>
                <small>Design Validation</small>
              </div>

              <div>
                <strong>50%</strong>
                <small>Faster Engineering</small>
              </div>

              <div>
                <strong>20%</strong>
                <small>Lower Total Cost</small>
              </div>
            </div>
          </div>

          <div className="about-image">
            <img src={aboutImage} alt="Transformer Engineering" />
            <div className="about-3d-badge">
              <span className="flying-spec-dot" style={{ background: "#29b6d1", boxShadow: "0 0 10px #29b6d1" }} />
              IEC 60076 Digital Twin Ready
            </div>
          </div>
        </section>

        {/* SERVICES */}
        <section className="services-section" id="services">
          <h2>Services :</h2>

          <h3>
            From complex workflows to intelligent engineering.
          </h3>

          <p className="services-intro">
            VOLTMATIC combines AI, industry knowledge and real-time data
            to help you move from specifications to optimized designs
            and cost-efficient solutions — faster.
          </p>

          <div className="services-grid">
            <article className="service-card">
              <span className="service-number">01</span>

              <h4>AI-Powered Specification Analysis</h4>

              <p>
                Upload customer specifications and let our AI analyze,
                compare and validate requirements against industry standards.
              </p>

              <ul>
                <li>Missing data auto-detection</li>
                <li>Standards compliance (IEC / IEEE)</li>
                <li>Instant design feasibility check</li>
              </ul>

              <small>Module: SpecEngine</small>
            </article>

            <article className="service-card">
              <span className="service-number">02</span>

              <h4>Intelligent BOM & Supplier Matching</h4>

              <p>
                Get accurate bills of materials and match components
                with the best suppliers based on availability, quality,
                and cost metrics.
              </p>

              <ul>
                <li>Automatic BOM generation</li>
                <li>Supplier matching & cost comparison</li>
                <li>Real-time supply chain inventory</li>
              </ul>

              <small>Module: BOMOptimizer</small>
            </article>

            <article className="service-card">
              <span className="service-number">03</span>

              <h4>Smart Cost Intelligence</h4>

              <p>
                Simulate copper-price volatility and get real-time
                cost insights to make better procurement and transformer
                design decisions.
              </p>

              <ul>
                <li>Copper price forecasting models</li>
                <li>Cost comparison multi-scenarios</li>
                <li>Total cost & efficiency optimization</li>
              </ul>

              <small>Module: CostIntel</small>
            </article>
          </div>
        </section>

        {/* CONTACT */}
        <section className="contact-section" id="contact">
          <h2>Contact Us</h2>

          <form
            className="contact-form"
            onSubmit={(e) => {
              e.preventDefault();
              setInquirySent(true);
            }}
          >
            <h3>Talk to our team</h3>

            <p>
              Tell us a little about your needs, and our team can help you
              explore the right solution.
            </p>

            <div className="contact-grid">
              <label>
                Full Name *
                <input
                  type="text"
                  placeholder="Your full name"
                  required
                />
              </label>

              <label>
                Work Email *
                <input
                  type="email"
                  placeholder="name@company.com"
                  required
                />
              </label>

              <label>
                Company Name *
                <input
                  type="text"
                  placeholder="Company name"
                  required
                />
              </label>

              <label>
                Job Role *
                <select required defaultValue="">
                  <option value="" disabled>Select your role</option>
                  <option>Engineering</option>
                  <option>Procurement</option>
                  <option>Management</option>
                  <option>Other</option>
                </select>
              </label>

              <label className="full-field">
                What would you like to discuss? *
                <select required defaultValue="">
                  <option value="" disabled>Select a topic</option>
                  <option>Request a Demo</option>
                  <option>Specification Analysis</option>
                  <option>BOM & Supplier Matching</option>
                  <option>Cost Intelligence</option>
                </select>
              </label>

              <label className="full-field">
                Message (optional)
                <textarea
                  placeholder="Tell us more about your requirements..."
                  rows="4"
                />
              </label>
            </div>

            <button type="submit" className="send-button">
              {inquirySent ? "Inquiry Received ✓" : "Send Inquiry →"}
            </button>

            <small className="privacy-note">
              Your information will only be used to respond to your inquiry.
            </small>
          </form>
        </section>
      </main>

      <Footer />
    </>
  );
}

export default Home;
