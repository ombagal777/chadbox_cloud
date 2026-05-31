const { z } = require("zod");

const ExecutionFileSchema = z.object({
  name: z.string().min(1).max(256),
  content: z.string().max(256 * 1024)
});

const ExecutionRequestSchema = z
  .object({
    language: z.string().min(1).max(64),
    version: z.string().min(1).max(32),
    files: z.array(ExecutionFileSchema).min(1).max(32),
    stdin: z.string().max(64 * 1024).optional(),
    args: z.array(z.string().max(1024)).max(64).optional(),
    compile_timeout: z.number().int().min(50).max(6000).optional(),
    run_timeout: z.number().int().min(50).max(6000).optional(),
    compile_memory_limit: z.number().int().positive().max(1024 * 1024 * 1024).optional(),
    run_memory_limit: z.number().int().positive().max(1024 * 1024 * 1024).optional()
  })
  .strict();

function calculatePayloadBytes(payload) {
  const filesSize = (payload.files || []).reduce(
    (sum, file) => sum + Buffer.byteLength(file.content || "", "utf8"),
    0
  );
  const stdinSize = Buffer.byteLength(payload.stdin || "", "utf8");
  const argsSize = (payload.args || []).reduce((sum, arg) => sum + Buffer.byteLength(arg || "", "utf8"), 0);
  return filesSize + stdinSize + argsSize;
}

module.exports = {
  ExecutionRequestSchema,
  calculatePayloadBytes
};
