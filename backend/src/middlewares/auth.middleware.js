import jwt from "jsonwebtoken"
import { env } from "../config/env.js";
import { prisma } from "../config/database.js";

// Reads the access token from the Authorization header.
// Verifies its signature, expiry, issuer and audience.
// Attaches the authenticated user's ID, store ID and role to req.user.
// Rejects missing or invalid tokens with 401.444

export async function authenticate(req, res, next) {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                success: false,
                message: "Authentication token is required."
            });
        }

        const token = authHeader.split(" ")[1];

        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Authentication token is required."
            });
        }
        const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
            issuer: "storepilot-api",
            audience: "storepilot-client",
            algorithms: ["HS256"]
        });
        if (typeof decoded === "string" ||
            !decoded.sub ||
            !decoded.storeId ||
            !["OWNER", "CASHIER"].includes(decoded.role)
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid authentication token."
            });
        }


        const session = await prisma.refreshSession.findFirst({
            where: {
                id: decoded.sid,
                userId: decoded.sub,
                revokedAt: null,
                expiresAt: { gt: new Date() }
            },
            include: {
                user: {
                    select: {
                        id: true,
                        storeId: true,
                        role: true,
                        isActive: true
                    }
                }
            }
        });

        if (
            !session ||
            !session.user.isActive ||
            session.user.storeId !== decoded.storeId ||
            session.user.role !== decoded.role
        ) {
            return res.status(401).json({
                success: false,
                message: "Session is invalid or expired. Please log in again."
            });
        }

        req.user = {
            id: decoded.sub,
            storeId: decoded.storeId,
            role: decoded.role,
            sessionId: decoded.sid
        };

        next();


    } catch (error) {
        if (error.name === "JsonWebTokenError" ||
            error.name === "TokenExpiredError" ||
            error.name === "NotBeforeError") {
            return res.status(401).json({
                success: false,
                message: "Invalid or expired authentication token."
            });
        }

        next(error);
    }
}
