import type { UIMessage } from 'ai';
import { MAX_FILES, generateId, isBinaryFile, shouldIncludeFile } from './fileUtils';
import { detectProjectCommands, createCommandsMessage, escapeBoltTags } from './projectCommands';
import { createMessage } from '~/lib/persistence/messageMigration';

export type FolderImportEntry = File | { file: File; relativePath: string };

export interface PreparedFolderImport {
  folderName: string;
  textEntries: Array<{ file: File; relativePath: string }>;
  binaryFilePaths: string[];
  skippedIgnoredCount: number;
  truncatedByLimit: boolean;
}

function getEntryFile(entry: FolderImportEntry): File {
  return entry instanceof File ? entry : entry.file;
}

function getEntryRelativePath(entry: FolderImportEntry): string {
  if (entry instanceof File) {
    return entry.webkitRelativePath.split('/').slice(1).join('/');
  }

  return entry.relativePath;
}

export async function collectEntriesFromDirectoryHandle(
  rootHandle: FileSystemDirectoryHandle,
  maxFiles: number = MAX_FILES,
): Promise<{
  entries: Array<{ file: File; relativePath: string }>;
  skippedIgnoredCount: number;
  truncatedByLimit: boolean;
}> {
  const entries: Array<{ file: File; relativePath: string }> = [];

  let skippedIgnoredCount = 0;
  let truncatedByLimit = false;

  async function walk(dirHandle: FileSystemDirectoryHandle, prefix: string): Promise<void> {
    if (typeof dirHandle.values !== 'function') {
      return;
    }

    for await (const handle of dirHandle.values()) {
      const relPath = prefix ? `${prefix}/${handle.name}` : handle.name;

      if (handle.kind === 'directory') {
        if (!shouldIncludeFile(`${relPath}/`)) {
          skippedIgnoredCount++;
          continue;
        }

        await walk(handle as FileSystemDirectoryHandle, relPath);

        if (truncatedByLimit) {
          return;
        }
      } else if (handle.kind === 'file') {
        if (!shouldIncludeFile(relPath)) {
          skippedIgnoredCount++;
          continue;
        }

        if (entries.length >= maxFiles) {
          truncatedByLimit = true;
          return;
        }

        const file = await (handle as FileSystemFileHandle).getFile();
        entries.push({ file, relativePath: relPath });
      }
    }
  }

  await walk(rootHandle, '');

  return { entries, skippedIgnoredCount, truncatedByLimit };
}

export async function prepareFolderImport(
  rawEntries: Array<{ file: File; relativePath: string }>,
  folderName: string,
  skippedIgnoredCount = 0,
  truncatedByLimit = false,
): Promise<PreparedFolderImport> {
  const fileChecks = await Promise.all(
    rawEntries.map(async (entry) => ({
      entry,
      isBinary: await isBinaryFile(entry.file),
    })),
  );

  const textEntries = fileChecks.filter((item) => !item.isBinary).map((item) => item.entry);
  const binaryFilePaths = fileChecks.filter((item) => item.isBinary).map((item) => item.entry.relativePath);

  return {
    folderName,
    textEntries,
    binaryFilePaths,
    skippedIgnoredCount,
    truncatedByLimit,
  };
}

export const createChatFromFolder = async (
  files: FolderImportEntry[],
  binaryFiles: string[],
  folderName: string,
): Promise<UIMessage[]> => {
  const fileArtifacts = await Promise.all(
    files.map(async (entry) => {
      const file = getEntryFile(entry);
      const relativePath = getEntryRelativePath(entry);

      return new Promise<{ content: string; path: string }>((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = () => {
          const content = reader.result as string;
          resolve({
            content,
            path: relativePath,
          });
        };
        reader.onerror = reject;
        reader.readAsText(file);
      });
    }),
  );

  const commands = await detectProjectCommands(fileArtifacts);
  const commandsMessage = createCommandsMessage(commands);

  const binaryFilesMessage =
    binaryFiles.length > 0
      ? `\n\nSkipped ${binaryFiles.length} binary files:\n${binaryFiles.map((f) => `- ${f}`).join('\n')}`
      : '';

  const filesMessage = createMessage({
    role: 'assistant',
    id: generateId(),
    text: `I've imported the contents of the "${folderName}" folder.${binaryFilesMessage}

<boltArtifact id="imported-files" title="Imported Files" type="bundled" >
${fileArtifacts
  .map(
    (file) => `<boltAction type="file" filePath="${file.path}">
${escapeBoltTags(file.content)}
</boltAction>`,
  )
  .join('\n\n')}
</boltArtifact>`,
  });

  const userMessage = createMessage({
    role: 'user',
    id: generateId(),
    text: `Import the "${folderName}" folder`,
  });

  const messages: UIMessage[] = [userMessage as UIMessage, filesMessage as UIMessage];

  if (commandsMessage) {
    messages.push(
      createMessage({
        role: 'user',
        id: generateId(),
        text: 'Setup the codebase and Start the application',
      }) as UIMessage,
    );
    messages.push(commandsMessage);
  }

  return messages;
};
