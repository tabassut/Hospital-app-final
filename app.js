const express = require('express');
const exphbs = require('express-handlebars');
const bodyParser = require('body-parser');
const methodOverride = require('method-override');
const util = require('util');
const db = require('./database/db-connector'); // must export { pool }

const app = express();
const port = 9239;

const query = util.promisify(db.pool.query).bind(db.pool);

app.engine('hbs', exphbs.engine({
  extname: '.hbs',
  defaultLayout: 'main',
  layoutsDir: __dirname + '/views/layouts/',
  partialsDir: __dirname + '/views/partials/',
  helpers: {
    eq: (a, b) => a === b
  }
}));
app.set('view engine', 'hbs');

app.use(express.static('public'));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(methodOverride('_method'));

app.post('/reset', async (req, res) => {
    try {
        db.pool.query('CALL ResetHospitalDB()');
        res.redirect('/');
    } catch (err) {
        console.error(err);
        res.status(500).send('Error resetting database');
    }
});

app.get('/', async (req, res) => {
  try {
    // run each SELECT separately (no need for multipleStatements)
    const departments = await query('SELECT * FROM Departments;');
    const doctors = await query('SELECT d.*, dep.departmentName FROM Doctors d LEFT JOIN Departments dep ON d.departmentID = dep.departmentID;');
    const patients = await query('SELECT * FROM Patients;');
    const appointments = await query("SELECT a.*, CONCAT(p.firstName, ' ', p.lastName) AS patientName FROM Appointments a LEFT JOIN Patients p ON a.patientID = p.patientID;");
    const doctorAppointments = await query('SELECT da.*, d.firstName AS doctorFirstName, d.lastName AS doctorLastName, a.appointmentDateTime FROM DoctorAppointments da JOIN Doctors d ON da.doctorID = d.doctorID JOIN Appointments a ON da.appointmentID = a.appointmentID;');
    const medicalRecords = await query('SELECT m.*, a.patientID, CONCAT(p.firstName, \' \', p.lastName) AS patientName FROM MedicalRecords m JOIN Appointments a ON m.appointmentID = a.appointmentID JOIN Patients p ON a.patientID = p.patientID;');

    res.render('home', {
      departments,
      doctors,
      patients,
      appointments,
      doctorAppointments,
      medicalRecords
    });
  } catch (err) {
    console.error('Error loading home data:', err);
    res.status(500).send('Error fetching data for home page');
  }
});

/* -------------------------
   Departments
   ------------------------- */
app.get('/departments', async (req, res) => {
  try {
    const queryStr = `
      SELECT d.*,
             GROUP_CONCAT(CONCAT(doc.firstName, ' ', doc.lastName) SEPARATOR ';;') AS doctors
      FROM Departments d
      LEFT JOIN Doctors doc ON d.departmentID = doc.departmentID
      GROUP BY d.departmentID;
    `;
    const data = await query(queryStr);
    res.render('departments', { data });
  } catch (err) {
    console.error('Error fetching departments:', err);
    res.status(500).send('Error fetching departments');
  }
});

app.get('/departments/:id/edit', async (req, res) => {
  try {
    const rows = await query('SELECT * FROM Departments WHERE departmentID = ?', [req.params.id]);
    if (!rows || rows.length === 0) return res.status(404).send('Department not found');
    res.render('edit-department', { department: rows[0] });
  } catch (err) {
    console.error('Error fetching department:', err);
    res.status(500).send('Error fetching department');
  }
});

// CREATE Dept -> use stored procedure
app.post('/departments', async (req, res) => {
  try {
    const { departmentName, floor, phoneNumber } = req.body;
    await query('CALL AddDepartment(?, ?, ?)', [departmentName || null, floor || null, phoneNumber || null]);
    res.redirect('/departments');
  } catch (err) {
    console.error('Error adding department:', err);
    res.status(500).send('Error adding department');
  }
});

// UPDATE Dept -> use stored procedure
app.put('/departments/:id', async (req, res) => {
  try {
    const { departmentName, floor, phoneNumber } = req.body;
    await query('CALL UpdateDepartment(?, ?, ?, ?)', [req.params.id, departmentName || null, floor || null, phoneNumber || null]);
    res.redirect('/departments');
  } catch (err) {
    console.error('Error updating department:', err);
    res.status(500).send('Error updating department');
  }
});

// DELETE Dept -> use stored procedure
app.delete('/departments/:id', async (req, res) => {
  try {
    await query('CALL DeleteDepartment(?)', [req.params.id]);
    res.redirect('/departments');
  } catch (err) {
    console.error('Error deleting department:', err);
    res.status(500).send('Error deleting department');
  }
});

/* -------------------------
   Doctors
   ------------------------- */
app.get('/doctors', async (req, res) => {
  try {
    const data = await query('SELECT d.*, dep.departmentName FROM Doctors d LEFT JOIN Departments dep ON d.departmentID = dep.departmentID;');
    res.render('doctors', { data });
  } catch (err) {
    console.error('Error fetching doctors:', err);
    res.status(500).send('Error fetching doctors');
  }
});

app.get('/doctors/new', async (req, res) => {
  try {
    const departments = await query('SELECT * FROM Departments;');
    res.render('new-doctor', { departments });
  } catch (err) {
    console.error('Error loading new doctor form:', err);
    res.status(500).send('Error loading new doctor form');
  }
});

app.get('/doctors/:id/edit', async (req, res) => {
  try {
    const doctorRows = await query('SELECT * FROM Doctors WHERE doctorID = ?', [req.params.id]);
    if (!doctorRows || doctorRows.length === 0) return res.status(404).send('Doctor not found');
    const departments = await query('SELECT * FROM Departments;');
    res.render('edit-doctor', { doctor: doctorRows[0], departments });
  } catch (err) {
    console.error('Error fetching doctor:', err);
    res.status(500).send('Error fetching doctor');
  }
});

// CREATE Doctor -> use proc
app.post('/doctors', async (req, res) => {
  try {
    const { firstName, lastName, email, specialty, departmentID, phoneExtension } = req.body;
    await query('CALL AddDoctor(?, ?, ?, ?, ?, ?)', [firstName || null, lastName || null, email || null, specialty || null, departmentID || null, phoneExtension || null]);
    res.redirect('/doctors');
  } catch (err) {
    console.error('Error adding doctor:', err);
    res.status(500).send('Error adding doctor');
  }
});

// UPDATE Doctor -> use proc
app.put('/doctors/:id', async (req, res) => {
  try {
    const { firstName, lastName, email, specialty, departmentID, phoneExtension } = req.body;
    await query('CALL UpdateDoctor(?, ?, ?, ?, ?, ?, ?)', [req.params.id, firstName || null, lastName || null, email || null, specialty || null, departmentID || null, phoneExtension || null]);
    res.redirect('/doctors');
  } catch (err) {
    console.error('Error updating doctor:', err);
    res.status(500).send('Error updating doctor');
  }
});

// DELETE Doctor -> use proc
app.delete('/doctors/:id', async (req, res) => {
  try {
    await query('CALL DeleteDoctor(?)', [req.params.id]);
    res.redirect('/doctors');
  } catch (err) {
    console.error('Error deleting doctor:', err);
    res.status(500).send('Error deleting doctor');
  }
});

/* -------------------------
   Patients
   ------------------------- */
app.get('/patients', async (req, res) => {
  try {
    const data = await query('SELECT * FROM Patients;');
    res.render('patients', { data });
  } catch (err) {
    console.error('Error fetching patients:', err);
    res.status(500).send('Error fetching patients');
  }
});

app.get('/patients/new', (req, res) => {
  res.render('new-patient');
});

app.get('/patients/:id/edit', async (req, res) => {
  try {
    const rows = await query('SELECT * FROM Patients WHERE patientID = ?', [req.params.id]);
    if (!rows || rows.length === 0) return res.status(404).send('Patient not found');
    res.render('edit-patient', { patient: rows[0] });
  } catch (err) {
    console.error('Error fetching patient:', err);
    res.status(500).send('Error fetching patient');
  }
});

// CREATE Patient -> use proc
app.post('/patients', async (req, res) => {
  try {
    const { email, firstName, lastName, phone, dateOfBirth, address, insuranceProvider } = req.body;
    await query('CALL AddPatient(?, ?, ?, ?, ?, ?, ?)', [email || null, firstName || null, lastName || null, phone || null, dateOfBirth || null, address || null, insuranceProvider || null]);
    res.redirect('/patients');
  } catch (err) {
    console.error('Error adding patient:', err);
    res.status(500).send('Error adding patient');
  }
});

// UPDATE Patient -> use proc
app.put('/patients/:id', async (req, res) => {
  try {
    const { email, firstName, lastName, phone, dateOfBirth, address, insuranceProvider } = req.body;
    await query('CALL UpdatePatient(?, ?, ?, ?, ?, ?, ?, ?)', [req.params.id, email || null, firstName || null, lastName || null, phone || null, dateOfBirth || null, address || null, insuranceProvider || null]);
    res.redirect('/patients');
  } catch (err) {
    console.error('Error updating patient:', err);
    res.status(500).send('Error updating patient');
  }
});

// DELETE Patient -> use proc
app.delete('/patients/:id', async (req, res) => {
  try {
    await query('CALL DeletePatient(?)', [req.params.id]);
    res.redirect('/patients');
  } catch (err) {
    console.error('Error deleting patient:', err);
    res.status(500).send('Error deleting patient');
  }
});

/* -------------------------
   Appointments
   ------------------------- */
app.get('/appointments', async (req, res) => {
  try {
    const data = await query("SELECT a.*, CONCAT(p.firstName, ' ', p.lastName) AS patientName FROM Appointments a LEFT JOIN Patients p ON a.patientID = p.patientID;");
    res.render('appointments', { data });
  } catch (err) {
    console.error('Error fetching appointments:', err);
    res.status(500).send('Error fetching appointments');
  }
});

app.get('/appointments/new', async (req, res) => {
  try {
    const patients = await query('SELECT * FROM Patients;');
    res.render('new-appointment', { patients });
  } catch (err) {
    console.error('Error loading new appointment form:', err);
    res.status(500).send('Error loading new appointment form');
  }
});

app.get('/appointments/:id/edit', async (req, res) => {
  try {
    const appointmentRows = await query('SELECT * FROM Appointments WHERE appointmentID = ?', [req.params.id]);
    if (!appointmentRows || appointmentRows.length === 0) return res.status(404).send('Appointment not found');
    const patients = await query('SELECT * FROM Patients;');
    res.render('edit-appointment', { appointment: appointmentRows[0], patients });
  } catch (err) {
    console.error('Error fetching appointment:', err);
    res.status(500).send('Error fetching appointment');
  }
});

// CREATE Appointment -> use proc
app.post('/appointments', async (req, res) => {
  try {
    const { patientID, appointmentDateTime, duration, status, reason, notes } = req.body;
    await query('CALL AddAppointment(?, ?, ?, ?, ?, ?)', [patientID || null, appointmentDateTime || null, duration || null, status || null, reason || null, notes || null]);
    res.redirect('/appointments');
  } catch (err) {
    console.error('Error adding appointment:', err);
    res.status(500).send('Error adding appointment');
  }
});

// UPDATE Appointment -> use proc
app.put('/appointments/:id', async (req, res) => {
  try {
    const { patientID, appointmentDateTime, duration, status, reason, notes } = req.body;
    await query('CALL UpdateAppointment(?, ?, ?, ?, ?, ?, ?)', [req.params.id, patientID || null, appointmentDateTime || null, duration || null, status || null, reason || null, notes || null]);
    res.redirect('/appointments');
  } catch (err) {
    console.error('Error updating appointment:', err);
    res.status(500).send('Error updating appointment');
  }
});

// DELETE Appointment -> use proc
app.delete('/appointments/:id', async (req, res) => {
  try {
    await query('CALL DeleteAppointment(?)', [req.params.id]);
    res.redirect('/appointments');
  } catch (err) {
    console.error('Error deleting appointment:', err);
    res.status(500).send('Error deleting appointment');
  }
});

/* -------------------------
   DoctorAppointments (junction)
   ------------------------- */
app.get('/doctorappointments', async (req, res) => {
  try {
    const data = await query('SELECT da.*, d.firstName AS doctorFirstName, d.lastName AS doctorLastName, a.appointmentDateTime FROM DoctorAppointments da JOIN Doctors d ON da.doctorID = d.doctorID JOIN Appointments a ON da.appointmentID = a.appointmentID;');
    res.render('doctorappointments', { data });
  } catch (err) {
    console.error('Error fetching doctor appointments:', err);
    res.status(500).send('Error fetching doctor appointments');
  }
});

app.get('/doctorappointments/new', async (req, res) => {
  try {
    const doctors = await query('SELECT * FROM Doctors;');
    const appointments = await query('SELECT * FROM Appointments;');
    res.render('new-doctorappointment', { doctors, appointments });
  } catch (err) {
    console.error('Error loading new doctorappointment form:', err);
    res.status(500).send('Error loading new doctorappointment form');
  }
});

app.get('/doctorappointments/:id/edit', async (req, res) => {
  try {
    const rows = await query('SELECT * FROM DoctorAppointments WHERE doctorAppointmentID = ?', [req.params.id]);
    if (!rows || rows.length === 0) return res.status(404).send('DoctorAppointment not found');
    const doctors = await query('SELECT * FROM Doctors;');
    const appointments = await query('SELECT * FROM Appointments;');
    res.render('edit-doctorappointment', { doctorappointment: rows[0], doctors, appointments });
  } catch (err) {
    console.error('Error fetching doctor appointment:', err);
    res.status(500).send('Error fetching doctor appointment');
  }
});

// CREATE DoctorAppointment -> use proc
app.post('/doctorappointments', async (req, res) => {
  try {
    const { doctorID, appointmentID, role, notes } = req.body;
    await query('CALL AddDoctorAppointment(?, ?, ?, ?)', [doctorID || null, appointmentID || null, role || null, notes || null]);
    res.redirect('/doctorappointments');
  } catch (err) {
    console.error('Error adding doctor appointment:', err);
    res.status(500).send('Error adding doctor appointment');
  }
});

// UPDATE DoctorAppointment -> use proc
app.put('/doctorappointments/:id', async (req, res) => {
  try {
    const { doctorID, appointmentID, role, notes } = req.body;
    await query('CALL UpdateDoctorAppointment(?, ?, ?, ?, ?)', [req.params.id, doctorID || null, appointmentID || null, role || null, notes || null]);
    res.redirect('/doctorappointments');
  } catch (err) {
    console.error('Error updating doctor appointment:', err);
    res.status(500).send('Error updating doctor appointment');
  }
});

// DELETE DoctorAppointment -> use proc
app.delete('/doctorappointments/:id', async (req, res) => {
  try {
    await query('CALL DeleteDoctorAppointment(?)', [req.params.id]);
    res.redirect('/doctorappointments');
  } catch (err) {
    console.error('Error deleting doctor appointment:', err);
    res.status(500).send('Error deleting doctor appointment');
  }
});

/* -------------------------
   MedicalRecords
   ------------------------- */
app.get('/medicalrecords', async (req, res) => {
  try {
    const data = await query("SELECT m.*, a.patientID, CONCAT(p.firstName, ' ', p.lastName) AS patientName FROM MedicalRecords m JOIN Appointments a ON m.appointmentID = a.appointmentID JOIN Patients p ON a.patientID = p.patientID;");
    res.render('medicalrecords', { data });
  } catch (err) {
    console.error('Error fetching medical records:', err);
    res.status(500).send('Error fetching medical records');
  }
});

app.get('/medicalrecords/new', async (req, res) => {
  try {
    const appointments = await query('SELECT * FROM Appointments;');
    res.render('new-medicalrecord', { appointments });
  } catch (err) {
    console.error('Error loading new medicalrecord form:', err);
    res.status(500).send('Error loading new medicalrecord form');
  }
});

app.get('/medicalrecords/:id/edit', async (req, res) => {
  try {
    const rows = await query('SELECT * FROM MedicalRecords WHERE recordID = ?', [req.params.id]);
    if (!rows || rows.length === 0) return res.status(404).send('Medical record not found');
    const appointments = await query('SELECT * FROM Appointments;');
    res.render('edit-medicalrecord', { medicalrecord: rows[0], appointments });
  } catch (err) {
    console.error('Error fetching medical record:', err);
    res.status(500).send('Error fetching medical record');
  }
});

// CREATE MedicalRecord -> use proc
app.post('/medicalrecords', async (req, res) => {
  try {
    const { appointmentID, diagnosis, prescription, followUpNeeded, createdDate } = req.body;
    // convert boolean-ish values to 0/1
    const follow = (followUpNeeded === 'on' || followUpNeeded === 'true' || followUpNeeded === true || followUpNeeded === 1) ? 1 : 0;
    await query('CALL AddMedicalRecord(?, ?, ?, ?, ?)', [appointmentID || null, diagnosis || null, prescription || null, follow, createdDate || null]);
    res.redirect('/medicalrecords');
  } catch (err) {
    console.error('Error adding medical record:', err);
    res.status(500).send('Error adding medical record');
  }
});

// UPDATE MedicalRecord -> use proc
app.put('/medicalrecords/:id', async (req, res) => {
  try {
    const { appointmentID, diagnosis, prescription, followUpNeeded, createdDate } = req.body;
    const follow = (followUpNeeded === 'on' || followUpNeeded === 'true' || followUpNeeded === true || followUpNeeded === 1) ? 1 : 0;
    await query('CALL UpdateMedicalRecord(?, ?, ?, ?, ?, ?)', [req.params.id, appointmentID || null, diagnosis || null, prescription || null, follow, createdDate || null]);
    res.redirect('/medicalrecords');
  } catch (err) {
    console.error('Error updating medical record:', err);
    res.status(500).send('Error updating medical record');
  }
});

// DELETE MedicalRecord -> use proc
app.delete('/medicalrecords/:id', async (req, res) => {
  try {
    await query('CALL DeleteMedicalRecord(?)', [req.params.id]);
    res.redirect('/medicalrecords');
  } catch (err) {
    console.error('Error deleting medical record:', err);
    res.status(500).send('Error deleting medical record');
  }
});



/* -------------------------
   Start server
   ------------------------- */
app.listen(port, '0.0.0.0', () => {
  console.log(`App listening at http://0.0.0.0:${port}`);
});