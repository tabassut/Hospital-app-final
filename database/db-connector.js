// ./database/db-connector.js

// Get an instance of mysql we can use in the app
var mysql = require('mysql2');

// Create a 'connection pool' using the provided credentials
var pool = mysql.createPool({
    connectionLimit : 10,
    host            : 'classmysql.engr.oregonstate.edu',
    user            : 'cs340_tabassut',
    password        : '5239',
    database        : 'cs340_tabassut'
});

// Export it for use in our applicaiton
module.exports.pool = pool;