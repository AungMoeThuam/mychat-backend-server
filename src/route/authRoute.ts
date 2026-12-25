import { Router } from "express";
import userController from "../controller/userController";
import { loginLimiter } from "../middleware/loginLimiter";
const authRoute = Router();

authRoute.post("/user/register", userController.registerUser);
authRoute.post("/user/login", loginLimiter, userController.loginUser);

export default authRoute;
