import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import logo from "../assets/logo.png";
import Transformer3DStage from "../components/three/Transformer3DStage";

function Splash() {
  const navigate = useNavigate();

  useEffect(() => {
    const timer = setTimeout(() => {
      navigate("/home");
    }, 2900);

    return () => clearTimeout(timer);
  }, [navigate]);

  return (
    <div className="splash-container">
      <div className="splash-3d-card fly-3d-card">
        <Transformer3DStage
          variant="splash"
          showControls={false}
          showChips={false}
        />
        <div className="splash-logo-frame">
          <img
            src={logo}
            alt="SWEDEC AI - Powered by Elsewedy Transformers"
            className="splash-logo"
          />
        </div>
        <p className="splash-3d-tagline">Initializing 3D Engineering Workspace</p>
        <div className="splash-3d-loader" aria-hidden="true">
          <span />
        </div>
        <button
          type="button"
          className="splash-skip-btn"
          onClick={() => navigate("/home")}
        >
          Enter 3D Experience →
        </button>
      </div>
    </div>
  );
}

export default Splash;
