import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildCoopDoc1HTML,
  buildCoopDoc2HTML,
  buildCoopDoc3HTML,
  buildCoopDoc4HTML,
  buildCompleteCoopDossierHTML,
  createFriendLivestockDefaults,
  wrapWordDocumentHTML,
} from '../src/lib/coop-doc-templates';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const targetDir = path.join(__dirname, '..', 'public', 'documents', 'cooperative-livestock');

/**
 * Generates clean editable Law 112.12 Word (.doc) and HTML founding documents
 * tailored for a Moroccan livestock farming cooperative (تربية المواشي).
 */
function main() {
  fs.mkdirSync(targetDir, { recursive: true });

  const livestockInput = createFriendLivestockDefaults(100);

  const files = [
    {
      name: '01-محضر-الجمع-العام-التأسيسي',
      title: 'محضر الجمع العام التأسيسي — تعاونية تربية المواشي',
      body: buildCoopDoc1HTML(livestockInput),
    },
    {
      name: '02-النظام-الأساسي-للتعاونية',
      title: 'النظام الأساسي للتعاونية — تربية المواشي (القانون 112.12)',
      body: buildCoopDoc2HTML(livestockInput),
    },
    {
      name: '03-لائحة-المؤسسين-والمكتتبين',
      title: 'لائحة الأعضاء المؤسسين والمكتتبين — تعاونية تربية المواشي',
      body: buildCoopDoc3HTML(livestockInput),
    },
    {
      name: '04-التزام-بوضع-مقر-رهن-الإشارة',
      title: 'التزام بوضع مقر رهن الإشارة — تعاونية تربية المواشي',
      body: buildCoopDoc4HTML(livestockInput),
    },
    {
      name: 'الملف-القانوني-الكامل-تعاونية-تربية-المواشي',
      title: 'الملف القانوني الكامل لتأسيس تعاونية تربية المواشي (القانون 112.12)',
      body: buildCompleteCoopDossierHTML(livestockInput),
    },
  ];

  for (const file of files) {
    const wrappedHtml = wrapWordDocumentHTML(file.title, file.body);
    fs.writeFileSync(path.join(targetDir, `${file.name}.doc`), wrappedHtml, 'utf8');
    fs.writeFileSync(path.join(targetDir, `${file.name}.html`), wrappedHtml, 'utf8');
    console.log(`Generated: ${file.name}.doc & .html`);
  }
}

main();
