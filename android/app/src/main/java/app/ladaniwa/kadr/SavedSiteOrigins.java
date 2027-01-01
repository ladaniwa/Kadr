package app.ladaniwa.kadr;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import static java.nio.file.LinkOption.NOFOLLOW_LINKS;
import static java.nio.file.StandardCopyOption.ATOMIC_MOVE;
import static java.nio.file.StandardCopyOption.REPLACE_EXISTING;
import static java.nio.file.StandardOpenOption.*;

/** Explicit local bookmarks only. Never persists a page, URL query, login, stream or network grant. */
final class SavedSiteOrigins {
    static final int LIMIT = 24;
    private static final String HEADER = "KADR-SAVED-ORIGINS/1\n";
    private static final int MAX_BYTES = 8192;
    private static final Object LOCK = new Object();
    private final Path live, staging;

    SavedSiteOrigins(File directory) {
        live = directory.toPath().resolve("kadr-saved-origins");
        staging = directory.toPath().resolve("kadr-saved-origins.next");
    }

    static String canonical(String raw) {
        if (raw == null || raw.length() > 1024) return null;
        String input = raw.trim();
        if (input.isEmpty()) return null;
        if (!input.contains("://")) input = "https://" + input;
        URI page = KadrRemoteUrls.page(input);
        if (page == null || page.getRawQuery() != null) return null;
        String path = page.getRawPath();
        if (path == null || (!path.isEmpty() && !path.equals("/"))) return null;
        return "https://" + page.getHost().toLowerCase(Locale.ROOT) + "/";
    }

    static final class Shelf {
        final List<String> origins;
        final boolean writable;

        private Shelf(List<String> origins, boolean writable) {
            this.origins = Collections.unmodifiableList(new ArrayList<>(origins));
            this.writable = writable;
        }
    }

    private static Shelf unavailable() { return new Shelf(Collections.emptyList(), false); }

    Shelf read() { synchronized (LOCK) { return inspect(); } }
    boolean add(String raw) { return change(raw, true); }
    boolean remove(String raw) { return change(raw, false); }

    private boolean change(String raw, boolean add) {
        String site = canonical(raw);
        if (site == null) return false;
        synchronized (LOCK) {
            Shelf current = inspect();
            if (!current.writable) return false;
            ArrayList<String> next = new ArrayList<>(current.origins);
            if (add) {
                if (next.contains(site)) return true;
                if (next.size() >= LIMIT) return false;
                next.add(site);
            } else if (!next.remove(site)) return true;
            return replace(next);
        }
    }

    private Shelf inspect() {
        try (InputStream stream = Files.newInputStream(live, READ, NOFOLLOW_LINKS)) {
            byte[] bytes = new byte[MAX_BYTES + 1];
            int n = 0;
            while (n < bytes.length) {
                final int count = stream.read(bytes, n, bytes.length - n);
                if (count == -1) break;
                n += count;
            }
            if (n > MAX_BYTES) return unavailable();
            // Strict ASCII including line separators; never decode an unknown path or damaged name.
            for (int i=0;i<n;i++) if (bytes[i] != '\n' && (bytes[i] < 0x21 || bytes[i] >= 0x7f))
                return unavailable();
            String record = new String(bytes, 0, n, StandardCharsets.US_ASCII);
            if (!record.startsWith(HEADER) || !record.endsWith("\n")) return unavailable();
            String body = record.substring(HEADER.length());
            List<String> sites = new ArrayList<>();
            if (!body.isEmpty()) {
                for (String site: body.substring(0, body.length()-1).split("\n", -1)) {
                    if (sites.size() == LIMIT || !site.equals(canonical(site)) || sites.contains(site)) return unavailable();
                    sites.add(site);
                }
            }
            return new Shelf(sites, true);
        } catch (NoSuchFileException absent) {
            return Files.isDirectory(live.getParent(), NOFOLLOW_LINKS)
                ? new Shelf(Collections.emptyList(), true) : unavailable();
        } catch (IOException | SecurityException failure) {
            return unavailable();
        }
    }

    private boolean replace(List<String> sites) {
        StringBuilder record = new StringBuilder(HEADER);
        for (String site: sites) record.append(site).append('\n');
        byte[] bytes = record.toString().getBytes(StandardCharsets.US_ASCII);
        if (bytes.length > MAX_BYTES) return false;
        try {
            try (FileChannel f = FileChannel.open(staging, CREATE, WRITE, TRUNCATE_EXISTING, NOFOLLOW_LINKS)) {
                ByteBuffer buffer = ByteBuffer.wrap(bytes);
                while (buffer.hasRemaining()) f.write(buffer);
                f.force(true);
            }
            Files.move(staging, live, ATOMIC_MOVE, REPLACE_EXISTING);
            return true;
        } catch (IOException | SecurityException failure) {
            return false;
        }
    }
}
