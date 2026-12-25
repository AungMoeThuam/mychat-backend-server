import { Router } from "express";
import fileController from "../controller/fileController";
const fileRoute = Router();

fileRoute.post("/fileupload", fileController.uploadFile);
fileRoute.post("/profileupload", fileController.uploadProfilePhoto);

export default fileRoute;
