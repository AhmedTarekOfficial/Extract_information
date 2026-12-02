
function Footer() {
  return (
    <footer className="footer">
      <div className="footer-grid">
        <div>
          <h3>▣ Transformatic</h3>
          <p>
            Computational intelligence platform engineered for
            transformer manufacturers, EPCs, and high-voltage
            grid infrastructure builders.
          </p>
          <small>ISO 9001 / IEC 60076 Architecture</small>
        </div>

        <div>
          <h4>Platform</h4>
          <a href="#home">Platform Architecture</a>
          <a href="#services">Digital Twin Simulation</a>
          <a href="#services">Thermal Hydraulics</a>
          <a href="#services">BOM Intelligence</a>
        </div>

        <div>
          <h4>Governance</h4>
          <a href="#contact">Security & NERC CIP</a>
          <a href="#contact">SOC 2 Type II</a>
          <a href="#contact">Role Permissions</a>
          <a href="#contact">Status</a>
        </div>

        <div>
          <h4>Company</h4>
          <a href="#contact">Terms of Service</a>
          <a href="#contact">Privacy Policy</a>
          <a href="#contact">Contact Engineering</a>
          <a href="#contact">Documentation</a>
        </div>
      </div>

      <div className="footer-bottom">
        <span>© 2026 Transformatic Inc. All rights reserved.</span>
        <span>Terms · Privacy · Security Disclosures</span>
      </div>
    </footer>
  );
}

export default Footer;
