import React, { useState } from "react";
import { useNavigate, Link, useLocation } from "react-router-dom";
import { Mail, Lock, Loader2, ArrowLeft, Eye, EyeOff } from "lucide-react";
import toast from "react-hot-toast";
import { useQueryClient } from "@tanstack/react-query";
import { signInWithPassword, sendPasswordResetEmail } from "../services/authService";
import { supabase } from "../supabaseClient";
import GoogleSignInButton from "../components/GoogleSignInButton";
import { DESIGNER_APP_URL } from "../config";

const Login = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(false);
  const [isResetMode, setIsResetMode] = useState(false); 
  const [showPassword, setShowPassword] = useState(false); 
  const [formData, setFormData] = useState({ email: "", password: "" });

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  // --- LOGIN LOGIC ---
  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const authData = await signInWithPassword(formData.email, formData.password);

      // Explicitly wait for session to fully initialize before firing navigation
      const {
        data: { session: fetchedSession },
        error: sessionError,
      } = await supabase.auth.getSession();

      const activeSession = authData?.session || fetchedSession;
      if (sessionError || !activeSession?.user) {
        throw new Error("Session initialization failed after login.");
      }

      // Synchronously set auth data in cache to prevent FOUC / false loading states
      queryClient.setQueryData(["auth", "session"], activeSession);
      queryClient.setQueryData(["auth", "user"], activeSession.user);
      await queryClient.invalidateQueries({ queryKey: ["auth"] });
      await queryClient.invalidateQueries({ queryKey: ["users"] });

      let userProfile = null;
      try {
        const { data } = await supabase
          .from("users")
          .select("role, profile_completed")
          .eq("id", activeSession.user.id)
          .maybeSingle();
        userProfile = data;
        if (userProfile) {
          queryClient.setQueryData(["users", activeSession.user.id], userProfile);
        }
      } catch {
        // non-blocking fallback
      }

      let isAdmin = userProfile?.role === "admin";
      if (!isAdmin) {
        try {
          const { data: rpcAdmin } = await supabase.rpc("is_admin");
          if (rpcAdmin === true) isAdmin = true;
        } catch {
          // ignore
        }
      }

      if (isAdmin) {
        toast.success("Welcome back, Admin!");
        const destination = location.state?.from?.pathname || "/admin";
        navigate(destination, { replace: true });
        return;
      }

      if (userProfile?.role === "designer") {
        window.location.href = `${DESIGNER_APP_URL}/dashboard`;
        return;
      }

      if (userProfile?.profile_completed === false) {
        toast.success("Welcome back!");
        navigate("/complete-profile", { replace: true });
        return;
      }

      toast.success("Welcome back!");
      navigate(location.state?.from?.pathname || "/", { replace: true });
    } catch (error) {
      toast.error(error.message || "Login failed");
    } finally {
      setLoading(false);
    }
  };

  // --- FORGOT PASSWORD LOGIC ---
  const handleResetPassword = async (e) => {
    e.preventDefault();
    const inputEmail = formData.email?.trim();
    if (!inputEmail) {
      toast.error("Please enter your email address.");
      return;
    }
    setLoading(true);
    try {
      const { data } = await supabase
        .from('users')
        .select('email')
        .eq('email', inputEmail)
        .maybeSingle();

      if (!data) {
        toast.error("No account found with this email.");
        return;
      }

      await sendPasswordResetEmail(inputEmail);
      toast.success("Email link sent");
      setIsResetMode(false);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col md:flex-row justify-center bg-white animate-fade-in">
      {/* Left side: Form container */}
      <div className="w-full md:w-1/2 flex flex-col justify-center px-6 py-8 md:px-12 xl:px-20 bg-white order-1">
        <div className="m-auto w-full max-w-md space-y-6 animate-slide-up">
          <div className="space-y-2">
            <h2 className="text-4xl font-bold text-gray-900 tracking-tight font-heading">
              {isResetMode ? "Reset Password" : "Sign In"}
            </h2>
            <p className="text-gray-500 font-sans font-light text-base">
              {isResetMode ? "Enter your email to receive a reset link" : "Access your personalized workspace"}
            </p>
          </div>

          {/* Google Sign In */}
          {!isResetMode && (
            <div className="space-y-4">
              <GoogleSignInButton label="Sign in with Google" />
              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-gray-100"></div>
                <span className="flex-shrink mx-4 text-gray-500 text-xs font-bold uppercase tracking-wider">or continue with email</span>
                <div className="flex-grow border-t border-gray-100"></div>
              </div>
            </div>
          )}

          {isResetMode ? (
            <form onSubmit={handleResetPassword} className="space-y-6">
              <div className="group relative border-b border-gray-100 focus-within:border-brand-accent transition-all duration-500 py-1.5">
                <label htmlFor="email" className="text-xs font-bold text-gray-500 tracking-widest uppercase block mb-1">Email Address</label>
                <div className="flex items-center">
                  <Mail className="h-5 w-5 text-gray-300 group-focus-within:text-brand-accent transition-colors duration-500 mr-3" />
                  <input type="email" id="email" name="email" autoComplete="email" value={formData.email} onChange={handleChange}
                    className="block w-full py-1.5 bg-transparent text-gray-900 placeholder-gray-300 text-base font-sans border-none outline-none focus:ring-0"
                    placeholder="name@example.com" required />
                </div>
              </div>
              <div className="pt-2">
                <button disabled={loading}
                  className="group relative w-full py-4 bg-gray-900 hover:bg-brand-accent text-white font-bold rounded-2xl transition-all duration-500 flex items-center justify-center gap-3 cursor-pointer shadow-xl shadow-slate-900/5 hover:shadow-brand-accent/25 hover:-translate-y-0.5 disabled:opacity-75">
                  {loading ? <Loader2 className="animate-spin h-5 w-5" /> : "Send Reset Link"}
                </button>
              </div>
              <button type="button" onClick={() => setIsResetMode(false)}
                className="w-full text-gray-500 hover:text-gray-900 text-sm flex items-center justify-center gap-2">
                <ArrowLeft size={14} /> Back to Login
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-6">
              <div className="space-y-5">
                {/* Email */}
                <div className="group relative border-b border-gray-100 focus-within:border-brand-accent transition-all duration-500 py-1.5">
                  <label htmlFor="email" className="text-xs font-bold text-gray-500 tracking-widest uppercase block mb-1">Email Address</label>
                  <div className="flex items-center">
                    <Mail className="h-5 w-5 text-gray-300 group-focus-within:text-brand-accent transition-colors duration-500 mr-3" />
                    <input type="email" id="email" name="email" autoComplete="email" value={formData.email} onChange={handleChange}
                      className="block w-full py-1.5 bg-transparent text-gray-900 placeholder-gray-300 text-base font-sans border-none outline-none focus:ring-0"
                      placeholder="name@example.com" required />
                  </div>
                </div>

                {/* Password */}
                <div className="group relative border-b border-gray-100 focus-within:border-brand-accent transition-all duration-500 py-1.5">
                  <div className="flex justify-between items-center mb-1">
                    <label htmlFor="password" className="text-xs font-bold text-gray-500 tracking-widest uppercase">Password</label>
                    <button type="button" onClick={() => setIsResetMode(true)}
                      className="text-xs text-orange-700 hover:text-orange-800 font-bold">Forgot Password?</button>
                  </div>
                  <div className="flex items-center">
                    <Lock className="h-5 w-5 text-gray-300 group-focus-within:text-brand-accent transition-colors duration-500 mr-3" />
                    <input type={showPassword ? "text" : "password"} id="password" name="password" autoComplete="current-password" value={formData.password} onChange={handleChange}
                      className="block w-full py-1.5 bg-transparent text-gray-900 placeholder-gray-300 text-base font-sans border-none outline-none focus:ring-0"
                      placeholder="••••••••" required />
                    <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)}
                      className="inline-grid min-h-8 min-w-8 place-items-center text-gray-500 hover:text-gray-900 transition-colors ml-2">
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <button disabled={loading}
                  className="group relative w-full py-4 bg-gray-900 hover:bg-brand-accent text-white font-bold rounded-2xl transition-all duration-500 flex items-center justify-center gap-3 cursor-pointer shadow-xl shadow-slate-900/5 hover:shadow-brand-accent/25 hover:-translate-y-0.5 disabled:opacity-75">
                  {loading ? <Loader2 className="animate-spin h-5 w-5" /> : "Sign In"}
                </button>
              </div>

              <div className="text-center text-sm text-gray-500">
                Don't have an account?{" "}
                <Link to="/register" className="text-gray-900 hover:text-brand-accent font-bold transition-colors">Sign Up</Link>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Right side: Dedicated Designer CTA */}
      <div className="w-full md:w-1/2 relative flex flex-col items-center justify-center p-12 text-center overflow-hidden order-2 bg-slate-950 min-h-[400px]">
        <div className="absolute inset-0 bg-gradient-to-br from-brand-accent to-orange-700 z-0"></div>
        <div className="absolute inset-0 bg-[url('https://images.unsplash.com/photo-1600607686527-6fb886090705?auto=format&fit=crop&w=1200&q=80')] opacity-20 mix-blend-overlay object-cover z-0"></div>
        <div className="relative z-10 max-w-md text-white space-y-6">
          <h2 className="text-4xl md:text-5xl font-extrabold tracking-tight font-heading leading-tight">
            Are you a Designer?
          </h2>
          <p className="text-lg text-white/90 font-medium leading-relaxed">
            Want to showcase your portfolio, connect with homeowners, and grow your firm? Join our exclusive network of professionals.
          </p>
          <div className="pt-4">
            <a href={DESIGNER_APP_URL} className="inline-block px-8 py-4 bg-white text-orange-700 font-bold rounded-xl shadow-2xl hover:shadow-orange-900/20 hover:-translate-y-1 transition-all active:scale-95">
              Sign up in Designers Portal
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;

