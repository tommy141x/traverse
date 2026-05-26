import { defineAuth } from "void/auth";
import { admin, organization } from "better-auth/plugins";

export default defineAuth(({ defaults }) => ({
	...defaults,
	plugins: [
		...(defaults.plugins ?? []),
		admin(),
		organization({
			// Email is sent from our own /api/admin/invitations route
			// so we leave sendInvitationEmail unset here
		}),
	],
}));
