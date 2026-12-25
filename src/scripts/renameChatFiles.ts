// Gives chat files uploaded before random names were used a random name, and
// updates the messages that use them. It can be run again safely if it stops.
import fs from "fs/promises";
import path from "path";
import { db, mongoose } from "../config/dbConnection";
import messagemodel from "../model/messageModel";
import { fileService } from "../service/fileService";
import { fileStoragePath } from "../utils/fileStoragePath";

async function renameChatFiles() {
  await db();
  if (mongoose.connection.readyState !== 1)
    throw new Error("cannot connect to the database!");

  let renamed = 0;
  for (const oldName of await fs.readdir(path.join(fileStoragePath, "chats"))) {
    if (oldName.startsWith(".") || fileService.isRandomFileName(oldName))
      continue;

    const newName = fileService.createFileName(oldName);
    const oldPath = fileService.getFilePath("chats", oldName);

    // the old file is removed last, so no message ever points to a missing file
    await fs.copyFile(oldPath, fileService.getFilePath("chats", newName));
    await messagemodel.updateMany(
      { content: oldName, type: { $ne: "text" } },
      { $set: { content: newName } }
    );
    await fs.rm(oldPath);
    renamed++;
  }
  console.log(`${renamed} chat files renamed.`);
}

renameChatFiles()
  .catch((error) => {
    console.error("Renaming stopped:", error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
