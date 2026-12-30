import {
  HWPX_MIMETYPE,
  buildContainerXml,
  buildManifestXml,
  buildVersionXml,
} from './templates/containerXml';
import { buildContentHpf } from './templates/contentHpf';
import { buildHeaderXml } from './templates/headerXml';
import { buildOralSectionXml, type OralRecordBuildInput } from './templates/oralSectionXml';

/**
 * OWPML (KS X 6101) 규격 구두 확인 평가 기록지 .hwpx 바이너리를 생성합니다.
 * - 규격 준수: `mimetype` 파일을 ZIP 최우선 엔트리로 무압축(STORE) 배치합니다.
 * - 번들 경량화를 위해 JSZip은 출력 시점에 동적 로드합니다.
 */
export async function buildOralRecordHwpxBytes(input: OralRecordBuildInput): Promise<Uint8Array> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const isoDate = new Date().toISOString();
  const docTitle = `${input.config.subject}_${input.config.assignmentTitle}_구두확인평가기록지`;

  // 1. mimetype 최우선 무압축(STORE) 배치 (OWPML/OCF 필수 규격)
  zip.file('mimetype', HWPX_MIMETYPE, { compression: 'STORE' });

  // 2. OCF / OWPML 메타 파일
  zip.file('version.xml', buildVersionXml(), { compression: 'DEFLATE' });
  zip.file('META-INF/container.xml', buildContainerXml(), { compression: 'DEFLATE' });
  zip.file('META-INF/manifest.xml', buildManifestXml(), { compression: 'DEFLATE' });
  zip.file(
    'Contents/content.hpf',
    buildContentHpf(docTitle, input.config.teacherName || 'AuthProbe', isoDate),
    { compression: 'DEFLATE' }
  );
  zip.file('Contents/header.xml', buildHeaderXml(), { compression: 'DEFLATE' });
  zip.file('Contents/section0.xml', buildOralSectionXml(input), { compression: 'DEFLATE' });

  return zip.generateAsync({
    type: 'uint8array',
    mimeType: HWPX_MIMETYPE,
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

export async function downloadOralRecordHwpx(input: OralRecordBuildInput): Promise<string> {
  const bytes = await buildOralRecordHwpxBytes(input);
  const blob = new Blob([bytes as unknown as BlobPart], { type: HWPX_MIMETYPE });
  const safeTitle = `${input.config.subject}_${input.config.assignmentTitle}_구두확인기록지`
    .replace(/[^\w가-힣-]+/g, '_')
    .slice(0, 60);
  const fileName = `${safeTitle}_${input.config.evaluationDate.replace(/-/g, '')}.hwpx`;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}
