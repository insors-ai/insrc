// Prevent a threaded transport from outliving the test process's resource
// checks. Select the synchronous sink before the IPC server and drivers load.
process.env.INSRC_MODE = 'probe-worker';
