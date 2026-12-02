import { Link } from "react-router-dom";
import DashboardIcon from "../components/dashboard/DashboardIcons";
import Transformer3DStage from "../components/three/Transformer3DStage";
import "./UserProjects.css";
import "./ProjectPages.css";

const projectSteps = [
  {
    icon: "document",
    title: "Project Details",
    description: "Client, scope, rating, and delivery information",
  },
  {
    icon: "cube",
    title: "Technical Requirements",
    description: "Standards, specifications, and validation rules",
  },
  {
    icon: "cost",
    title: "BOM and Costing",
    description: "Core materials, copper hedging, and supplier matching",
  },
];

function NewProject() {
  return (
    <div className="new-project-page">
      <div className="new-project-navigation">
        <Link to="/user/projects" className="project-back-link">
          <DashboardIcon name="arrowLeft" size={16} />
          Back to My Projects
        </Link>
        <span className="dashboard-demo-badge">Implementation placeholder</span>
      </div>

      <header className="new-project-header">
        <div className="new-project-heading">
          <span className="projects-title-icon">
            <DashboardIcon name="plus" size={26} />
          </span>
          <div>
            <p className="dashboard-section-label">NEW PROJECT</p>
            <h1>Create New Project</h1>
            <p>Start a transformer engineering lifecycle with structured technical requirements.</p>
          </div>
        </div>
      </header>

      <section className="new-project-placeholder">
        <div style={{ width: "100%", maxWidth: 680, marginBottom: 22 }}>
          <Transformer3DStage variant="dashboard" />
        </div>
        <h2>3D Transformer Project Configurator</h2>
        <p>
          The navigation and protected workspace are working. This placeholder does not create a
          server-side project because no projects API is connected yet. The planned workflow is
          outlined below.
        </p>

        <div className="new-project-steps">
          {projectSteps.map((step) => (
            <article className="new-project-step" key={step.title}>
              <DashboardIcon name={step.icon} size={23} />
              <strong>{step.title}</strong>
              <span>{step.description}</span>
            </article>
          ))}
        </div>

        <Link to="/user/projects" className="projects-new-button">
          Return to My Projects
          <DashboardIcon name="arrowRight" size={17} />
        </Link>
      </section>
    </div>
  );
}

export default NewProject;
