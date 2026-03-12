import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [
    GitHub,
    Google,
    Credentials({
      name: "Guest",
      credentials: {
        name: { label: "Name", type: "text", placeholder: "Guest User" },
      },
      async authorize(credentials) {
        const name =
          (credentials?.name as string)?.trim() || "Guest";
        return {
          id: `guest-${Date.now()}`,
          name,
          email: null,
          image: null,
        };
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === "credentials") return true;
      try {
        await prisma.user.upsert({
          where: {
            provider_providerId: {
              provider: account!.provider,
              providerId: account!.providerAccountId!,
            },
          },
          update: { name: user.name, email: user.email, image: user.image },
          create: {
            provider: account!.provider,
            providerId: account!.providerAccountId!,
            name: user.name,
            email: user.email,
            image: user.image,
          },
        });
      } catch (err) {
        console.error("Failed to upsert user:", err);
      }
      return true;
    },
    async session({ session, token }) {
      if (token?.sub) {
        session.user.id = token.sub;
      }
      if (token?.dbUserId) {
        session.user.id = token.dbUserId as string;
      }
      return session;
    },
    async jwt({ token, account }) {
      if (account && account.provider !== "credentials") {
        try {
          const dbUser = await prisma.user.findUnique({
            where: {
              provider_providerId: {
                provider: account.provider,
                providerId: account.providerAccountId!,
              },
            },
            select: { id: true },
          });
          if (dbUser) {
            token.dbUserId = String(dbUser.id);
          }
        } catch {
          // DB not ready yet, use sub
        }
      }
      return token;
    },
  },
  pages: {
    signIn: "/auth/signin",
  },
  session: {
    strategy: "jwt",
  },
});
