/**
 * EPIC-P110 T110.3: Tests für den Dienste-Sammler (systemctl, docker ps, ss).
 */
import { describe, expect, it } from "vitest";
import { parseSystemctl, parseDockerPs, parseSS } from "../../../src/features/netz/infrastructure/dienste.ts";

describe("parseSystemctl", () => {
  it("parst laufende Units", () => {
    const ausgabe = `
nginx.service loaded active running A high performance web server
postgresql.service loaded active running PostgreSQL, the world's most advanced open source database server
    `.trim();
    const dienste = parseSystemctl(ausgabe);
    expect(dienste).toHaveLength(2);
    expect(dienste[0]).toMatchObject({
      id: "nginx.service",
      name: "A high performance web server",
      status: "running",
    });
    expect(dienste[1]).toMatchObject({
      id: "postgresql.service",
      name: "PostgreSQL, the world's most advanced open source database server",
      status: "running",
    });
  });

  it("parst fehlgeschlagene Units", () => {
    const ausgabe = `
broken.service loaded failed failed A broken service
    `.trim();
    const dienste = parseSystemctl(ausgabe);
    expect(dienste).toHaveLength(1);
    expect(dienste[0]).toMatchObject({
      id: "broken.service",
      status: "failed",
    });
  });

  it("ignoriert leere Zeilen", () => {
    const ausgabe = `
nginx.service loaded active running A high performance web server

    `.trim();
    const dienste = parseSystemctl(ausgabe);
    expect(dienste).toHaveLength(1);
  });
});

describe("parseDockerPs", () => {
  it("parst laufende Container", () => {
    const ausgabe = `
mycontainer|Up 2 hours|abc123
another|Up 5 minutes|def456
    `.trim();
    const container = parseDockerPs(ausgabe);
    expect(container).toHaveLength(2);
    expect(container[0]).toMatchObject({
      id: "docker:abc123",
      name: "mycontainer",
      status: "running",
    });
    expect(container[1]).toMatchObject({
      id: "docker:def456",
      name: "another",
      status: "running",
    });
  });

  it("parst beendete Container", () => {
    const ausgabe = `
exited|Exited (0) 2 hours ago|xyz789
    `.trim();
    const container = parseDockerPs(ausgabe);
    expect(container).toHaveLength(1);
    expect(container[0]).toMatchObject({
      id: "docker:xyz789",
      name: "exited",
      status: "stopped",
    });
  });

  it("parst fehlgeschlagene Container", () => {
    const ausgabe = `
failed|Exited (1) 5 minutes ago|fail123
    `.trim();
    const container = parseDockerPs(ausgabe);
    expect(container).toHaveLength(1);
    expect(container[0]).toMatchObject({
      id: "docker:fail123",
      name: "failed",
      status: "stopped",
    });
  });
});

describe("parseSS", () => {
  it("parst lauschende Sockets", () => {
    const ausgabe = `
Netid State  Recv-Q Send-Q Local Address:Port  Peer Address:Port Process
tcp   LISTEN 0      128    0.0.0.0:80          0.0.0.0:*         users:(("nginx",pid=1234,fd=6))
tcp   LISTEN 0      128    127.0.0.1:5432      0.0.0.0:*         users:(("postgres",pid=5678,fd=5))
    `.trim();
    const ports = parseSS(ausgabe);
    expect(ports).toHaveLength(2);
    expect(ports[0]).toMatchObject({
      port: 80,
      protokoll: "tcp",
      prozess: "nginx",
    });
    expect(ports[1]).toMatchObject({
      port: 5432,
      protokoll: "tcp",
      prozess: "postgres",
    });
  });

  it("ignoriert Header und leere Zeilen", () => {
    const ausgabe = `
Netid State  Recv-Q Send-Q Local Address:Port  Peer Address:Port Process

tcp   LISTEN 0      128    0.0.0.0:80          0.0.0.0:*         users:(("nginx",pid=1234,fd=6))
    `.trim();
    const ports = parseSS(ausgabe);
    expect(ports).toHaveLength(1);
  });

  it("parst Ports ohne Prozess", () => {
    const ausgabe = `
Netid State  Recv-Q Send-Q Local Address:Port  Peer Address:Port Process
tcp   LISTEN 0      128    0.0.0.0:8080        0.0.0.0:*
    `.trim();
    const ports = parseSS(ausgabe);
    expect(ports).toHaveLength(1);
    expect(ports[0]).toMatchObject({
      port: 8080,
      protokoll: "tcp",
      prozess: null,
    });
  });
});