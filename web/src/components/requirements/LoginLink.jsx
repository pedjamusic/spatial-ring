import { Link, useLocation } from "react-router-dom";
import { primaryButton } from "./styles";

// Login returns to the page this is on.
export default function LoginLink() {
  const location = useLocation();
  return (
    <Link to="/login" state={{ from: location }} className={`${primaryButton} min-h-11 shrink-0`}>
      Log in
    </Link>
  );
}
