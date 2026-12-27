import { Request, Response } from "express";
import fs from "fs";
import { Transform } from "stream";
import { pipeline } from "stream/promises";
import multer, { MulterError } from "multer";
import { ErrorResponse } from "../utils/helper";
import usermodel from "../model/userModel";
import { Worker } from "worker_threads";
import path from "path";
import { fileStoragePath } from "../utils/fileStoragePath";
import { CustomRequest } from "../utils/types";
import { fileService } from "../service/fileService";

const MAX_PROFILE_PHOTO_SIZE = 5 * 1024 * 1024; // 5 MB
const MAX_CHAT_FILE_SIZE = 100 * 1024 * 1024; // 100 MB
const CHAT_FILE_TOO_LARGE = "file size should not exceed 100 MB!";

const imageExtensions = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/svg+xml": ".svg",
};

// Stops uploads that do not declare their size in advance
function limitFileSize() {
  let size = 0;
  return new Transform({
    transform(chunk, encoding, callback) {
      size += chunk.length;
      if (size > MAX_CHAT_FILE_SIZE) callback(new Error(CHAT_FILE_TOO_LARGE));
      else callback(null, chunk);
    },
  });
}

function compressVideo(fileName: string): Promise<boolean> {
  return new Promise((resolve) => {
    const worker = new Worker(
      path.join(__dirname, "../worker-threads/fileCompressingWorker.js"),
      { workerData: { fileName } }
    );
    worker.on("message", (isCompressed) => resolve(isCompressed === true));
    worker.on("error", (error) => {
      console.log("err in worker", error);
      resolve(false);
    });
  });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, fileStoragePath + "/profiles");
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, file.fieldname + "-" + uniqueSuffix + imageExtensions[file.mimetype]);
  },
});

let m = multer({
  storage,
  limits: { fileSize: MAX_PROFILE_PHOTO_SIZE },
  fileFilter: (req, file, cb) => {
    if (!Object.hasOwn(imageExtensions, file.mimetype)) {
      cb(
        new Error(
          "file type not allowed! File format should be JPG, JPEG, PNG, SVG, GIF or WebP files."
        )
      );
    } else cb(null, true);
  },
});
let upload = m.single("uploadPhoto");

const fileController = {
  uploadProfilePhoto: async function (req: CustomRequest, res: Response) {
    upload(req, res, async function (err) {
      if (err instanceof MulterError && err.code === "LIMIT_FILE_SIZE")
        return res
          .status(413)
          .json(ErrorResponse("file size should not exceed 5 MB!"));

      if (err instanceof MulterError)
        return res.status(500).json(ErrorResponse("Multer error!"));

      if (err) return res.status(500).json(ErrorResponse(err.message));

      if (!req.file)
        return res.status(400).json(ErrorResponse("photo is missing!"));

      try {
        let file = req.file;
        const userId = req.encodedToken._id;

        const oldResult = await usermodel.findOne({
          _id: userId,
        });

        const result = await usermodel.findOneAndUpdate(
          {
            _id: userId,
          },
          {
            $set: {
              profilePhoto: {
                path: file.filename,
                mimetype: file.mimetype,
                size: file.size,
                createdAt: new Date(),
              },
            },
          },
          {
            returnDocument: "after",
          }
        ).select("-password");

        await fileService.deleteFile("profiles", oldResult.profilePhoto.path);

        return res.status(200).json(result);
      } catch (error) {
        return res.status(500).json(ErrorResponse("server error!"));
      }
    });
  },
  uploadFile: async function (req: Request, res: Response) {
    const originalName = req.headers["x-filename"];
    if (typeof originalName !== "string" || !originalName)
      return res.status(400).json(ErrorResponse("file name is missing!"));

    if (Number(req.headers["content-length"]) > MAX_CHAT_FILE_SIZE)
      return res.status(413).json(ErrorResponse(CHAT_FILE_TOO_LARGE));

    const fileName = fileService.createFileName(originalName);
    const isVideoFile = path.extname(fileName) === ".mp4";
    const uploadFolder = isVideoFile ? "temp" : "chats";

    try {
      await pipeline(
        req,
        limitFileSize(),
        fs.createWriteStream(fileService.getFilePath(uploadFolder, fileName))
      );
    } catch (error) {
      await fileService.deleteFile(uploadFolder, fileName);
      return res.status(500).json(ErrorResponse("error in file upload!"));
    }

    if (!isVideoFile)
      return res.status(200).json({ status: "success", fileName });

    const isCompressed = await compressVideo(fileName);
    if (isCompressed) {
      try {
        await fileService.keepSmallerVideo(fileName);
      } catch (error) {
        // the compressed video can still be used
        console.error("Comparing video sizes failed:", error);
      }
    }
    await fileService.deleteFile("temp", fileName);
    if (isCompressed)
      return res.status(200).json({ status: "success", fileName });

    await fileService.deleteFile("chats", fileName);
    return res.status(404).json(ErrorResponse("error in file upload!"));
  },
};

export default fileController;
