import { auth } from "void/client";

export { auth };
export const useSession = auth.useSession;
export const signOut = () => auth.signOut();
export const signInWithDiscord = () => auth.signIn.social({ provider: "discord" });
