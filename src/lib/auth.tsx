"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  GoogleAuthProvider,
  signInWithPopup,
  User,
} from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { auth, functions } from "@/lib/firebase";
import { upsertUserProfile } from "@/lib/firestore";

export type UserRole = "user" | "admin" | null;

async function getUserRole(firebaseUser: User): Promise<Exclude<UserRole, null>> {
  const token = await firebaseUser.getIdTokenResult();
  return token.claims.admin === true ? "admin" : "user";
}

interface AuthContextType {
  user: User | null;
  isLoggedIn: boolean;
  isLoading: boolean;
  role: UserRole;
  login: (email: string, password: string) => Promise<UserRole>;
  loginWithGoogle: () => Promise<UserRole>;
  signup: (email: string, password: string, displayName: string) => Promise<void>;
  logout: () => Promise<void>;
  sendVerification: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  updateName: (name: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [role, setRole] = useState<UserRole>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        const userRole = await getUserRole(firebaseUser);
        setUser(firebaseUser);
        setIsLoggedIn(true);
        setRole(userRole);
        // Ensure a Firestore profile exists for this user (covers pre-existing Auth accounts)
        try {
          await upsertUserProfile(firebaseUser.uid, {
            displayName: firebaseUser.displayName ?? "Unknown",
            email: firebaseUser.email ?? "",
            role: userRole,
            status: "offline",
          });
        } catch (err) {
          console.error("Failed to create user profile in Firestore:", err);
        }
      } else {
        setUser(null);
        setIsLoggedIn(false);
        setRole(null);
      }
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const login = async (email: string, password: string): Promise<UserRole> => {
    const result = await signInWithEmailAndPassword(auth, email, password);
    const userRole = await getUserRole(result.user);
    setUser(result.user);
    setIsLoggedIn(true);
    setRole(userRole);
    return userRole;
  };

  // New Google users get their Firestore profile from the onAuthStateChanged
  // listener above, the same as any other first sign-in.
  const loginWithGoogle = async (): Promise<UserRole> => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const result = await signInWithPopup(auth, provider);
    const userRole = await getUserRole(result.user);
    setUser(result.user);
    setIsLoggedIn(true);
    setRole(userRole);
    return userRole;
  };

  const signup = async (email: string, password: string, displayName: string): Promise<void> => {
    const result = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(result.user, { displayName });
    await upsertUserProfile(result.user.uid, {
      displayName,
      email,
      role: "user",
      status: "offline",
    });
    const sendCode = httpsCallable(functions, "sendVerificationCode");
    await sendCode();
  };

  const sendVerification = async (): Promise<void> => {
    if (auth.currentUser) {
      const sendCode = httpsCallable(functions, "sendVerificationCode");
      await sendCode();
    }
  };

  const resetPassword = async (email: string): Promise<void> => {
    await sendPasswordResetEmail(auth, email);
  };

  const changePassword = async (currentPassword: string, newPassword: string): Promise<void> => {
    if (!auth.currentUser || !auth.currentUser.email) throw new Error("Not signed in");
    const credential = EmailAuthProvider.credential(auth.currentUser.email, currentPassword);
    await reauthenticateWithCredential(auth.currentUser, credential);
    await updatePassword(auth.currentUser, newPassword);
  };

  const updateName = async (name: string): Promise<void> => {
    if (auth.currentUser) {
      await updateProfile(auth.currentUser, { displayName: name });
      // Trigger re-render with updated user object
      setUser({ ...auth.currentUser } as User);
    }
  };

  const logout = async (): Promise<void> => {
    await signOut(auth);
    setUser(null);
    setIsLoggedIn(false);
    setRole(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoggedIn,
        isLoading,
        role,
        login,
        loginWithGoogle,
        signup,
        logout,
        sendVerification,
        resetPassword,
        updateName,
        changePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

export function AuthGuard({ children }: { children: ReactNode }) {
  const { isLoggedIn, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !isLoggedIn) {
      router.replace("/login");
    }
  }, [isLoggedIn, isLoading, router]);

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-wenav-purple border-t-transparent" />
      </div>
    );
  }

  if (!isLoggedIn) return null;
  return <>{children}</>;
}

export function AdminGuard({ children }: { children: ReactNode }) {
  const { isLoggedIn, isLoading, role } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading) {
      if (!isLoggedIn) {
        router.replace("/login");
      } else if (role !== "admin") {
        router.replace("/dashboard");
      }
    }
  }, [isLoggedIn, isLoading, role, router]);

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-wenav-purple border-t-transparent" />
      </div>
    );
  }

  if (!isLoggedIn || role !== "admin") return null;
  return <>{children}</>;
}
