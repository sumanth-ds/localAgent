package expo.modules.backgrounddownloader

import java.io.InputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import kotlin.concurrent.thread

/**
 * Minimal blocking HTTP/1.1 test server.
 *
 * `android.jar` does not expose `com.sun.net.httpserver`, so the download
 * integration tests serve payloads from a plain loopback socket instead. The
 * server understands just enough of HTTP to exercise the registry: status
 * codes, `Content-Length`, byte ranges and chunked transfer encoding.
 */
internal class TestHttpServer(
  private val routes: Map<String, (Request) -> Response>
) : AutoCloseable {

  data class Request(val path: String, val rangeStart: Long)

  data class Response(
    val status: Int,
    val body: ByteArray,
    val contentRange: String? = null,
    val chunked: Boolean = false
  )

  private val serverSocket = ServerSocket(0, 50, InetAddress.getLoopbackAddress())
  private val acceptThread: Thread
  @Volatile private var running = true

  val baseUrl: String
    get() = "http://127.0.0.1:${serverSocket.localPort}"

  init {
    acceptThread = thread(isDaemon = true, name = "test-http-accept") {
      while (running) {
        val socket = try {
          serverSocket.accept()
        } catch (_: Exception) {
          break
        }
        thread(isDaemon = true, name = "test-http-worker") { handle(socket) }
      }
    }
  }

  private fun handle(socket: Socket) {
    socket.use { client ->
      val input = client.getInputStream().buffered()
      val requestLine = readLine(input) ?: return
      val parts = requestLine.split(' ')
      if (parts.size < 2) return
      val path = parts[1].substringBefore('?')

      var rangeStart = 0L
      while (true) {
        val header = readLine(input) ?: break
        if (header.isEmpty()) break
        if (header.startsWith("Range:", ignoreCase = true)) {
          rangeStart = header.substringAfter("bytes=")
            .substringBefore('-')
            .trim()
            .toLongOrNull() ?: 0L
        }
      }

      val handler = routes[path]
      val response = handler?.invoke(Request(path, rangeStart)) ?: Response(404, ByteArray(0))
      write(client.getOutputStream(), response)
    }
  }

  private fun write(output: OutputStream, response: Response) {
    val header = buildString {
      append("HTTP/1.1 ${response.status} ${reason(response.status)}\r\n")
      append("Connection: close\r\n")
      append("Accept-Ranges: bytes\r\n")
      if (response.chunked) {
        append("Transfer-Encoding: chunked\r\n")
      } else {
        append("Content-Length: ${response.body.size}\r\n")
      }
      response.contentRange?.let { append("Content-Range: $it\r\n") }
      append("\r\n")
    }
    output.write(header.toByteArray())
    if (response.chunked) {
      if (response.body.isNotEmpty()) {
        output.write(response.body.size.toString(16).toByteArray())
        output.write("\r\n".toByteArray())
        output.write(response.body)
        output.write("\r\n".toByteArray())
      }
      output.write("0\r\n\r\n".toByteArray())
    } else {
      output.write(response.body)
    }
    output.flush()
  }

  private fun reason(status: Int): String = when (status) {
    200 -> "OK"
    206 -> "Partial Content"
    404 -> "Not Found"
    416 -> "Range Not Satisfiable"
    else -> "Error"
  }

  private fun readLine(input: InputStream): String? {
    val builder = StringBuilder()
    while (true) {
      val byte = input.read()
      if (byte < 0) return if (builder.isEmpty()) null else builder.toString()
      when (byte) {
        '\r'.code -> continue
        '\n'.code -> return builder.toString()
        else -> builder.append(byte.toChar())
      }
    }
  }

  override fun close() {
    running = false
    try {
      serverSocket.close()
    } catch (_: Exception) {
      // Closing an already closed socket is harmless in teardown.
    }
    acceptThread.interrupt()
  }
}
