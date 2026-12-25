import jwt from "jsonwebtoken";

const TOKEN_LIFETIME = "7d";

function createToken(user: { _id: unknown; name?: string }) {
  return jwt.sign(
    { _id: user._id, name: user.name },
    process.env.SECRETKEY,
    { expiresIn: TOKEN_LIFETIME }
  );
}

// maxAge also ends tokens that were created before tokens had an expiry date
function verifyToken(token: string) {
  return jwt.verify(token, process.env.SECRETKEY, {
    maxAge: TOKEN_LIFETIME,
  }) as {
    _id: string;
    name: string;
    iat: number; // the issued timestamp of the jwt token
  };
}

export { createToken, verifyToken };
