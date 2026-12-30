import { RouterProvider } from "react-router"
import { router } from "./routes"
import { AuthProvider } from "./contexts/AuthContext"
import PWAInstallButton from "./components/PWAInstallButton"

export default function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
      <PWAInstallButton />
    </AuthProvider>
  )
}
