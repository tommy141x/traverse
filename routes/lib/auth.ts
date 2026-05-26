import { requireAuth } from "void/auth";

export function requireAdmin(c: Parameters<typeof requireAuth>[0]) {
	const user = requireAuth(c);
	if ((user as { role?: string }).role !== "admin") return null;
	return user;
}
