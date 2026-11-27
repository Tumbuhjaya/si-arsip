const db = require('./config/database');

(async () => {
  try {
    // First, let's see what companies exist
    const [companies] = await db.query('SELECT id, nama FROM perusahaan WHERE deleted_at IS NULL');
    console.log('Companies:', companies);
    
    // For each company, if there is a master_cv entry, set template based on company name or default
    for (const company of companies) {
      const [masterCvs] = await db.query(
        'SELECT id FROM master_cv WHERE id_perusahaan = ? AND deleted_at IS NULL',
        [company.id]
      );
      if (masterCvs.length > 0) {
        // Determine template based on company name (example mapping)
        let template = 'corporate'; // default
        const lowerName = company.nama.toLowerCase();
        if (lowerName.includes('hrv') || lowerName.includes('planner')) {
          template = 'creative'; // or whatever fits HRV Planner
        } else if (lowerName.includes('tekno') || lowerName.includes('startup') || lowerName.includes('teknologi')) {
          template = 'technology';
        } else if (lowerName.includes('akademik') || lowerName.includes('universitas') || lowerName.includes('sekolah')) {
          template = 'academic';
        } else if (lowerName.includes('minimal') || lowerName.includes('modern')) {
          template = 'minimalis';
        }
        
        await db.query(
          'UPDATE master_cv SET template = ? WHERE id_perusahaan = ? AND deleted_at IS NULL',
          [template, company.id]
        );
        console.log(`Set template '${template}' for company ${company.nama} (id ${company.id})`);
      }
    }
    
    console.log('Done setting master CV templates');
  } catch (err) {
    console.error('Error:', err.message);
  }
})();