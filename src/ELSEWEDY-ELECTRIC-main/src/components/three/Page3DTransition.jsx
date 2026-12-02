import { useLocation } from "react-router-dom";

function Page3DTransition({ children }) {
  const location = useLocation();
  // Group dashboard subroutes so sidebar/topbar stay anchored while main content animates
  const transitionKey = location.pathname.startsWith("/user")
    ? "workspace-shell"
    : location.pathname;

  return (
    <div key={transitionKey} className="page-3d-stage">
      {children}
    </div>
  );
}

export default Page3DTransition;
